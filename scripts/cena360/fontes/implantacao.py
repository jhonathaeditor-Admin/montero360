#!/usr/bin/env python3
"""Gera scripts/cena360/dados/condominio.json — a geometria EXTERNA do Spazio Montero usada pela cena-mestre.

Lê as fontes privadas (saida/fontes-privadas/, fora do Git) e escreve só o que a cena precisa: contornos, posições,
alturas e o código da fonte de cada informação. Nada de plantas internas, nomes de moradores ou documentos.

Sistema de coordenadas (o mesmo da cena, das câmeras, das vistas leves e das regiões de toque):
  origem  canto D do lote (inferior esquerdo da prancha F01, divisa de fundos × divisa esquerda)
  X       para a direita da prancha F01 (m)        Z  para baixo da prancha F01 (m) — a frente do lote tem Z negativo
  Y       para cima; Y = cota − 580,00 m
  "para cima" da prancha aponta para o azimute 18,667° (N 18°40' E), conforme os rumos do lote na F01.

Uso:  python3 scripts/cena360/fontes/implantacao.py
"""
import json, math, os, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import torres as T  # noqa: E402

RAIZ = Path(__file__).resolve().parents[3]
PRIV = RAIZ / 'saida/fontes-privadas'
ACH = PRIV / 'achados'
SAIDA = RAIZ / 'scripts/cena360/dados/condominio.json'

K = 0.2 * 25.4 / 72  # m por ponto PDF na escala 1:200
ORIGEM_PT = (206.8, 1921.1)


def r2(v):
    return round(v, 2)


def carregar(caminho):
    with open(caminho, encoding='utf-8') as f:
        return json.load(f)


def registro_privado():
    """Arquivo, caminho no Drive e data de cada prancha: só em saida/fontes-privadas/ (fora do Git)."""
    inv = PRIV / 'drive/inventario.json'
    if not inv.exists():
        return
    itens = carregar(inv)
    reg = {}
    for cod in FONTES:
        if not cod.startswith('F0'):
            continue
        achados = [i for i in itens if (i.get('title') or '').endswith(f'-{cod}.pdf')]
        reg[cod] = [{'arquivo': i['title'], 'caminho': i.get('path'), 'modificado': i.get('modifiedTime')} for i in achados]
    with open(PRIV / 'registro-fontes.json', 'w', encoding='utf-8') as fp:
        json.dump(reg, fp, ensure_ascii=False, indent=1)


# --- fontes -------------------------------------------------------------------------------------------------------
FONTES = {
    'F01': {'documento': 'Projeto arquitetônico, prancha F01 (revisão assinada de 23/11/2018)', 'prancha': '01/08',
            'conteudo': 'Implantação 1:200, quadro de áreas, notas de muros e passeios', 'data': '2018-11-23'},
    'F02': {'documento': 'Projeto arquitetônico, prancha F02 (revisão assinada de 23/11/2018)', 'prancha': '02/08',
            'conteudo': 'Bonecos de áreas, perfis do terreno (cortes AA′ e BB′ 1:200, níveis do térreo), mapa chave com os finais, elevação frontal'},
    'F03': {'documento': 'Projeto arquitetônico, prancha F03 (revisão assinada de 23/11/2018)', 'prancha': '03/08',
            'conteudo': 'Torres 03 e 04: térreo, tipo, cobertura, barrilete, caixa d’água (1:75), quadro de esquadrias'},
    'F04': {'documento': 'Projeto arquitetônico, prancha F04 (revisão assinada de 23/11/2018)', 'prancha': '04/08',
            'conteudo': 'Torres 03 e 04: cortes AA e BB, elevações 01 e 02 (rótulo 1/75; medido 1:100)'},
    'F05': {'documento': 'Projeto arquitetônico, prancha F05 (revisão assinada de 23/11/2018)', 'prancha': '05/08',
            'conteudo': 'Torres 01 e 02: térreo, tipo, cobertura, barrilete (1:75); apartamentos adaptáveis'},
    'F06': {'documento': 'Projeto arquitetônico, prancha F06 (revisão assinada de 23/11/2018)', 'prancha': '06/08',
            'conteudo': 'Torres 01 e 02: cortes AA e BB, elevações 01 e 02 (1:100)'},
    'F07': {'documento': 'Projeto arquitetônico, prancha F07 (revisão assinada de 23/11/2018)', 'prancha': '07/08', 'conteudo': 'Salão de festas, guarita (modelo 2A PNE), central telecom'},
    'F08': {'documento': 'Projeto arquitetônico, prancha F08 (revisão assinada de 23/11/2018)', 'prancha': '08/08',
            'conteudo': 'Lixo e apoios, central de GLP e reúso, multiplay e piscinas, caixa d’água aflorada, casa de máquinas, gerador'},
    'VAG': {'documento': 'App de vagas do condomínio', 'prancha': '-',
            'conteudo': 'Geometria das 256 vagas, motos, visitantes e áreas; conferida sobre a F01 por semelhança (resíduo 2,4 cm)'},
    'FOT': {'documento': 'Fotos do condomínio (2023)', 'prancha': '-', 'conteudo': 'Materiais e cores observados; anteriores à cobertura das vagas'},
    'SIN': {'documento': 'Informação do síndico', 'prancha': '-', 'conteudo': 'Cobertura atual de todas as vagas (existência confirmada)'},
    'DRN': {'documento': 'Ensaio fotográfico de drone (08/12/2026)', 'prancha': '-', 'data': '2026-12-08',
            'conteudo': 'Estado construído visto do alto: implantação, telhados, placas solares, coberturas das vagas, cores e entorno (fotogrametria local; só números derivados)'},
}


def lote():
    # Vértices pelo traçado da F01 (linha preta 0,12) e conferidos com os 4 comprimentos documentados (±1 cm).
    A, B, C, D = (0.0, -119.89), (88.60, -99.17), (88.60, 0.0), (0.0, 0.0)
    return {
        'poligono': [A, B, C, D],
        'lados': [
            {'de': 'A', 'para': 'B', 'comprimento': 91.00, 'confronta': 'Avenida das Indústrias (frente)', 'rumo': 'NW 58°10\'19" SE'},
            {'de': 'B', 'para': 'C', 'comprimento': 99.17, 'confronta': 'Rua Almerinda S. Coelho', 'rumo': 'SW 18°40\' NE'},
            {'de': 'C', 'para': 'D', 'comprimento': 88.60, 'confronta': 'divisa de fundos', 'rumo': 'NW 71°20\' SE'},
            {'de': 'D', 'para': 'A', 'comprimento': 119.89, 'confronta': 'divisa lateral esquerda', 'rumo': 'SW 18°40\' NE'},
        ],
        'area_declarada': 9704.87,
        'fonte': 'F01', 'status': 'confirmado',
    }


def transf_vagas():
    t = carregar(ACH / 'implantacao/transf-vagas-f01.json')
    R, s, tt = t['R'], t['s'], t['t']

    def f(x, y):
        return (s * (R[0][0] * x + R[0][1] * y) + tt[0], s * (R[1][0] * x + R[1][1] * y) + tt[1])
    return f


def retangulo(f, r):
    cantos = [f(r['x'], r['y']), f(r['x'] + r['w'], r['y']), f(r['x'] + r['w'], r['y'] + r['h']), f(r['x'], r['y'] + r['h'])]
    xs = [c[0] for c in cantos]; zs = [c[1] for c in cantos]
    return {'x': r2(sum(xs) / 4), 'z': r2(sum(zs) / 4), 'lx': r2(max(xs) - min(xs)), 'lz': r2(max(zs) - min(zs))}


def fileiras(vagas):
    """Agrupa vagas em fileiras: mesma orientação, alinhadas pelo fundo e contíguas (vão ≤ 0,6 m)."""
    grupos = []
    for v in sorted(vagas, key=lambda v: (v['orient'], round(v['z'] if v['orient'] == 'z' else v['x'], 0))):
        pass
    resto = list(vagas)
    while resto:
        semente = resto.pop(0)
        g = [semente]
        mudou = True
        while mudou:
            mudou = False
            for v in list(resto):
                if v['orient'] != semente['orient']:
                    continue
                for w in g:
                    if v['orient'] == 'x':  # vaga comprida em X: fileira corre em Z
                        alinhado = abs(v['x'] - w['x']) < 0.5 and abs(v['z'] - w['z']) < (v['lz'] + w['lz']) / 2 + 0.6
                    else:
                        alinhado = abs(v['z'] - w['z']) < 0.5 and abs(v['x'] - w['x']) < (v['lx'] + w['lx']) / 2 + 0.6
                    if alinhado:
                        g.append(v); resto.remove(v); mudou = True
                        break
        grupos.append(g)
    saida = []
    for i, g in enumerate(sorted(grupos, key=lambda g: (min(v['z'] - v['lz'] / 2 for v in g), min(v['x'] for v in g)))):
        x0 = min(v['x'] - v['lx'] / 2 for v in g); x1 = max(v['x'] + v['lx'] / 2 for v in g)
        z0 = min(v['z'] - v['lz'] / 2 for v in g); z1 = max(v['z'] + v['lz'] / 2 for v in g)
        saida.append({'id': f'F{i + 1:02d}', 'orient': g[0]['orient'], 'vagas': [v['id'] for v in g],
                      'x0': r2(x0), 'x1': r2(x1), 'z0': r2(z0), 'z1': r2(z1)})
    return saida


def principal():
    app = carregar(ACH / 'implantacao/vagas-app.json')
    niveis = carregar(ACH / 'implantacao/niveis-f01.json')
    f = transf_vagas()

    vagas = []
    for k, r in sorted(app['vagas'].items(), key=lambda kv: int(kv[0])):
        g = retangulo(f, r)
        vagas.append({'id': f'V{int(k):03d}', **g, 'pne': bool(r.get('pne')), 'orient': 'x' if g['lx'] > g['lz'] else 'z'})
    motos = []
    for k, r in sorted(app['motos'].items()):
        motos.append({'id': k, **retangulo(f, r)})
    visitantes = [{'id': f'VIS{i + 1}', **retangulo(f, r)} for i, r in enumerate(app['visitantes'])]

    nomes = {'lazer': 'Área de lazer e piscina', 'salao': 'Salão de festas', 'apoios': 'Apoios e telecom', 'multiplay': 'Playground',
             'caixa': "Caixa d'água", 'guarita': 'Guarita', 'bike': 'Bicicletário', 'lixo': 'Lixeira', 'motos': 'Motos', 'glp': 'Central de GLP'}
    areas = []
    for a in app['areas']:
        areas.append({'id': a['id'], 'nome': nomes.get(a['id'], a['nome']), 'tipo': a['tipo'], **retangulo(f, a), 'fonte': 'VAG+F01', 'status': 'confirmado'})

    # Torres: posição pela F01 (centro da caixa 40,77 × 12,17 conferido com o contorno digitalizado, erro médio ≤ 0,2 m);
    # tipologia, vãos e níveis pelas F03–F06; rotação pelo mapa chave da F02 (T04 girada 180°, nenhuma espelhada).
    tipos = {k: T.tipologia(k) for k in ('T0102', 'T0304')}
    torres = []
    for t, (cx, cz) in zip(T.TORRES, [(20.53, -83.00), (20.53, -34.83), (48.40, -34.83), (77.17, -34.83)]):
        torres.append({**t, 'x': cx, 'z': cz, 'lx': 12.17, 'lz': 40.77, 'espelhada': False, 'pavimentos': 8, 'unidades_por_pavimento': 8,
                       'fonte': 'F01 (posição), F02 (mapa chave: finais e rotação), F03/F05 (plantas)', 'status': 'confirmado'})

    dados = {
        'versao': 1,
        'sistema': {
            'origem': 'canto D do lote (divisa de fundos × divisa lateral esquerda), F01', 'unidade': 'metro',
            'eixos': 'X = direita da prancha F01; Z = para baixo da prancha F01; Y = para cima',
            'cota_referencia': 580.00, 'azimute_cima_folha': 18.667,
            'conferencia_escala': '4 lados do lote na F01 conferidos com os comprimentos documentados (tolerância 1 cm); área 9.704,4 m² medida × 9.704,87 m² declarada',
        },
        'norte': -18.667,  # graus: gira o azimute solar do norte verdadeiro para o "para cima" da prancha
        'fontes': FONTES,
        'lote': lote(),
        'torres': torres,
        'torre_tipos': tipos,
        'unidades': T.unidades(tipos),
        'vagas': vagas,
        'fileiras': fileiras(vagas),
        'motos': motos,
        'visitantes': visitantes,
        'areas': areas,
        'niveis': [{'x': r2(n['X']), 'z': r2(n['Z']), 'cota': n['cota']} for n in niveis],
        'muros': {'divisa': {'altura': 1.90, 'fonte': 'F01 (nota)', 'status': 'confirmado'},
                  'frontal': {'altura': 2.20, 'fonte': 'F01 (nota)', 'status': 'confirmado'}},
        'cobertura_vagas': {
            'existe': True, 'fonte': 'SIN', 'status': 'confirmado (existência)',
            'parametros': {'altura_livre': 2.30, 'beiral': 0.35, 'material': 'telha metálica trapezoidal sobre perfis de aço',
                           'pilar': 'tubo 100 × 100 mm', 'viga': 'perfil U 150 mm', 'modulo_pilares': 5.0},
            'parametros_status': 'provisorio — sem projeto da cobertura nas pastas lidas; aguardar foto atual ou vídeo do drone',
        },
    }
    # Achados complementares dos levantamentos (quando já existem): a cena usa o que estiver confirmado.
    det = ACH / 'implantacao-detalhada.json'
    if det.exists():
        dados['implantacao'] = carregar(det)
        # no dado versionado, a fonte pelo código (o nome do arquivo fica no registro privado)
        if 'fonte_principal' in dados['implantacao']:
            dados['implantacao']['fonte_principal'] = 'F01 (implantação 1:200), vetores extraídos da prancha'
    # salas com interior (Administração no bloco de Apoios; antiga TELECOM, hoje base da zeladora): síntese privada
    # das pesquisas (achados/salas.json) → só números derivados e o código das fontes
    # ensaio de drone (08/12/2026): só números derivados da fotogrametria (achados/drone-2026.json, privado)
    drn = ACH / 'drone-2026.json'
    if drn.exists():
        dados['drone'] = {k: v for k, v in carregar(drn).items() if not k.startswith('_')}
    sal = ACH / 'salas.json'
    if sal.exists():
        dados['salas'] = {k: v for k, v in carregar(sal).items() if not k.startswith('_')}
    SAIDA.parent.mkdir(parents=True, exist_ok=True)
    with open(SAIDA, 'w', encoding='utf-8') as fp:
        json.dump(dados, fp, ensure_ascii=False, indent=1)
    registro_privado()
    print(f'{SAIDA.relative_to(RAIZ)}: {len(vagas)} vagas em {len(dados["fileiras"])} fileiras, {len(motos)} motos, '
          f'{len(areas)} áreas, {len(dados["niveis"])} níveis' + (', implantação detalhada' if det.exists() else ''))


if __name__ == '__main__':
    principal()
