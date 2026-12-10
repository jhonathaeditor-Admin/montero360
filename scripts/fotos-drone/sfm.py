#!/usr/bin/env python3
"""Fotogrametria (COLMAP via pycolmap, CPU) do ensaio de drone — por etapas retomáveis.

  sfm.py <projeto> extrair  <lista.txt|todas> [--max 3200]   características SIFT (câmera única SIMPLE_RADIAL)
  sfm.py <projeto> casar    [--modo exaustivo|sequencial]     correspondências verificadas
  sfm.py <projeto> mapear                                     reconstrução incremental (esparsa)
  sfm.py <projeto> georref                                    Sim3 para o GPS da DJI em metros locais (ENU) + relatório

<projeto> é uma pasta da área de trabalho (ex.: sfm/piloto); as imagens vêm de <trabalho>/reveladas (JPEG revelados,
sem metadados) e as posições de <trabalho>/inventario/inventario.json. A correção de lente do DNG já foi aplicada na
revelação: o modelo de câmera só ajusta o resíduo (um parâmetro radial).
Ambiente: uv venv .venv --python 3.12 && uv pip install --python .venv/bin/python pycolmap numpy pillow opencv-python-headless scipy
"""
import json, math, os, sys, time
import numpy as np
import pycolmap

TRAB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMAGENS = os.path.join(TRAB, 'reveladas')
proj, etapa = sys.argv[1], sys.argv[2]
args = sys.argv[3:]
opc = lambda nome, padrao: args[args.index('--' + nome) + 1] if '--' + nome in args else padrao
os.makedirs(proj, exist_ok=True)
DB = os.path.join(proj, 'base.db')
inv = {r['arquivo'].rsplit('.', 1)[0] + '.jpg': r for r in json.load(open(os.path.join(TRAB, 'inventario', 'inventario.json')))}

# referencial local ENU (metros): origem no centro das posições do próprio ensaio (calculada do inventário, que fica na
# área de trabalho privada — nenhuma coordenada do local fica neste arquivo), vertical = altura relativa à decolagem
LAT0 = float(np.mean([float(r['GpsLatitude']) for r in inv.values()]))
LON0 = float(np.mean([float(r['GpsLongitude']) for r in inv.values()]))
R = 6378137.0
def enu(r):
    lat, lon = float(r['GpsLatitude']), float(r['GpsLongitude'])
    e = math.radians(lon - LON0) * R * math.cos(math.radians(LAT0))
    n = math.radians(lat - LAT0) * R
    return np.array([e, n, float(r['RelativeAltitude'])])

t0 = time.time()
if etapa == 'extrair':
    lista = args[0]
    nomes = sorted(os.listdir(IMAGENS)) if lista == 'todas' else [l.strip().rsplit('.', 1)[0] + '.jpg' for l in open(lista) if l.strip()]
    nomes = [n for n in nomes if n.endswith('.jpg')]
    json.dump(nomes, open(os.path.join(proj, 'imagens.json'), 'w'))
    leitor = pycolmap.ImageReaderOptions(camera_model='SIMPLE_RADIAL')
    ext = pycolmap.FeatureExtractionOptions()
    ext.max_image_size = int(opc('max', '3200'))
    ext.sift.max_num_features = 12000
    ext.num_threads = 15
    pycolmap.extract_features(DB, IMAGENS, image_names=nomes, camera_mode=pycolmap.CameraMode.SINGLE, reader_options=leitor, extraction_options=ext)
    with pycolmap.Database.open(DB) as db:
        print('imagens', db.num_images(), 'câmeras', db.num_cameras(), 'keypoints', db.num_keypoints())
elif etapa == 'casar':
    modo = opc('modo', 'exaustivo')
    mo = pycolmap.FeatureMatchingOptions(); mo.num_threads = 15
    if modo == 'exaustivo':
        pycolmap.match_exhaustive(DB, matching_options=mo)
    else:
        po = pycolmap.SequentialPairingOptions(); po.overlap = 12; po.quadratic_overlap = True
        pycolmap.match_sequential(DB, matching_options=mo, pairing_options=po)
    with pycolmap.Database.open(DB) as db:
        print('pares casados', db.num_matched_image_pairs(), 'pares verificados', db.num_verified_image_pairs())
elif etapa == 'mapear':
    op = pycolmap.IncrementalPipelineOptions()
    op.num_threads = 15
    op.multiple_models = True
    saida = os.path.join(proj, 'esparsa'); os.makedirs(saida, exist_ok=True)
    recs = pycolmap.incremental_mapping(DB, IMAGENS, saida, options=op)
    for k, r in recs.items():
        print('modelo', k, r.summary())
elif etapa == 'georref':
    saida = os.path.join(proj, 'esparsa')
    modelos = sorted(d for d in os.listdir(saida) if d.isdigit())
    rel = {'modelos': []}
    nomes_todas = json.load(open(os.path.join(proj, 'imagens.json')))
    seqs = json.load(open(os.path.join(TRAB, 'inventario', 'sequencias.json')))
    seq_de = {f.rsplit('.', 1)[0] + '.jpg': s['id'] for s in seqs for f in s['fotos']}
    for m in modelos:
        rec = pycolmap.Reconstruction(os.path.join(saida, m))
        nomes = [im.name for im in rec.images.values()]
        locs = [enu(inv[n]) for n in nomes]
        # Sim3 robusto: centros das câmeras → posições GPS (erro máximo 6 m por câmera para a RANSAC)
        ro = pycolmap.RANSACOptions(); ro.max_error = 6.0
        sim = pycolmap.align_reconstruction_to_locations(rec, nomes, np.array(locs, dtype=np.float64), min_common_images=3, ransac_options=ro)
        if sim is None:
            print('modelo', m, 'sem alinhamento'); continue
        rec.transform(sim)
        dst = os.path.join(proj, 'georref', m); os.makedirs(dst, exist_ok=True); rec.write(dst)
        res = []
        for im in rec.images.values():
            c = im.projection_center(); g = enu(inv[im.name])
            res.append(np.linalg.norm(c - g))
        por_seq = {}
        for im in rec.images.values():
            por_seq.setdefault(seq_de.get(im.name, '?'), 0); por_seq[seq_de.get(im.name, '?')] += 1
        cam = next(iter(rec.cameras.values()))
        info = {'modelo': m, 'imagens_registradas': rec.num_reg_images(), 'de': len(nomes_todas), 'pontos3D': rec.num_points3D(),
                'erro_reprojecao_px': float(rec.compute_mean_reprojection_error()), 'comprimento_medio_trilha': float(rec.compute_mean_track_length()),
                'escala_sim3': float(np.asarray(sim.scale).ravel()[0]),'residuo_gps_m': {'mediana': float(np.median(res)), 'p90': float(np.percentile(res, 90)), 'max': float(np.max(res))},
                'camera': {'modelo': cam.model.name, 'params': [float(x) for x in cam.params], 'largura': cam.width, 'altura': cam.height},
                'por_sequencia': dict(sorted(por_seq.items()))}
        rel['modelos'].append(info)
        print(json.dumps(info, ensure_ascii=False))
    json.dump(rel, open(os.path.join(proj, 'relatorio.json'), 'w'), indent=1, ensure_ascii=False)
print('etapa %s em %.0f s' % (etapa, time.time() - t0))
