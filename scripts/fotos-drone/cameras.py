#!/usr/bin/env python3
"""Câmeras casadas: a pose recuperada de cada foto escolhida, no sistema do projeto, e a foto sem distorção residual.

  cameras.py <projeto-sfm> <id> [<id> ...]      id = S05:3 (sequência:posição) ou nome do arquivo
    → <projeto>/casadas/cameras.json (sem nomes de arquivo nem coordenadas geográficas: só o id e a pose no projeto)
    → <projeto>/casadas/<id>.jpg   (a foto revelada, sem a distorção radial residual: pinhole, PRIVADA)

Pose no projeto: pos, alvo (1 m à frente), cima (−y da imagem), fov vertical em graus, aspecto, desvio do centro
óptico (fração do quadro; o SIMPLE_RADIAL mantém o centro no meio: desvio 0). O render usa essa câmera sem lente; a foto
passa pelo mesmo modelo pinhole (cv2.undistort com o k1 estimado), para as bordas coincidirem.
O render de cada câmera: node scripts/cena360/casadas.mjs <cameras.json> <saída> --tema nublado.
"""
import json, math, os, sys
import numpy as np
import cv2
import pycolmap

TRAB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
proj = sys.argv[1]; ids = sys.argv[2:]
al = json.load(open(os.path.join(proj, 'alinhamento.json')))
e = al['enu_para_projeto']; s = e['escala']; R2 = np.array(e['R']); t2 = np.array(e['t']); chao = al['chao_enu']
seqs = {q['id']: [f.rsplit('.', 1)[0] + '.jpg' for f in q['fotos']] for q in json.load(open(os.path.join(TRAB, 'inventario', 'sequencias.json')))}
rec = pycolmap.Reconstruction(os.path.join(proj, 'georref', '0'))
por_nome = {im.name: im for im in rec.images.values()}

def enu_para_proj_ponto(p):
    q = s * (R2 @ p[:2]) + t2
    return np.array([q[0], (p[2] - chao) * s, -q[1]])
def enu_para_proj_dir(d):
    q = R2 @ d[:2]
    v = np.array([q[0], d[2], -q[1]]); return v / np.linalg.norm(v)

out = []
dst = os.path.join(proj, 'casadas'); os.makedirs(dst, exist_ok=True)
for ident in ids:
    nome = seqs[ident.split(':')[0]][int(ident.split(':')[1])] if ':' in ident else ident
    im = por_nome.get(nome)
    if im is None:
        print(ident, 'NÃO REGISTRADA'); continue
    cam = rec.cameras[im.camera_id]
    M = im.cam_from_world().matrix()                 # 3×4, mundo ENU → câmera
    Rc, tc = M[:, :3], M[:, 3]
    C = -Rc.T @ tc                                   # centro da câmera (ENU)
    frente = Rc.T @ np.array([0, 0, 1.0]); cima = Rc.T @ np.array([0, -1.0, 0])
    f, cx, cy, k1 = cam.params
    fov = math.degrees(2 * math.atan(cam.height / 2 / f))
    pos = enu_para_proj_ponto(C); fr = enu_para_proj_dir(frente); up = enu_para_proj_dir(cima)
    reg = {'id': ident, 'pos': [round(v, 3) for v in pos], 'alvo': [round(v, 3) for v in pos + fr], 'cima': [round(v, 4) for v in up],
           'fov': round(fov, 3), 'aspecto': cam.width / cam.height, 'largura': cam.width, 'altura': cam.height,
           'desvio': [round((cx - cam.width / 2) / cam.width, 5), round((cy - cam.height / 2) / cam.height, 5)], 'k1': k1,
           'pontos_vistos': im.num_points3D, 'altura_sobre_chao_m': round(float(pos[1]), 1)}
    out.append(reg)
    img = cv2.imread(os.path.join(TRAB, 'reveladas', nome))
    K = np.array([[f, 0, cx], [0, f, cy], [0, 0, 1]])
    # SIMPLE_RADIAL: x_d = x (1 + k r²) — o cv2 usa k1 no mesmo sentido (coordenadas normalizadas)
    sem = cv2.undistort(img, K, np.array([k1, 0, 0, 0]))
    cv2.imwrite(os.path.join(dst, ident.replace(':', '-') + '.jpg'), sem, [cv2.IMWRITE_JPEG_QUALITY, 92])
    print(ident, 'pos', reg['pos'], 'fov %.2f' % fov, 'pontos', reg['pontos_vistos'])
json.dump(out, open(os.path.join(dst, 'cameras.json'), 'w'), indent=1)
