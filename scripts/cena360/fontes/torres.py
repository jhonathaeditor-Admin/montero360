"""Torres do Spazio Montero: tipologias (contorno, vãos por face, varandas, núcleo) e cadastro das 256 unidades.

Fonte: pranchas F03/F05 (plantas tipo e térreo, 1:75), F04/F06 (cortes e elevações, 1:100 medido) e F02 (mapa
chave com os finais escritos em cada torre). Transcrição em saida/fontes-privadas/achados/plantas-cortes-fachadas.md.

Referencial da PLANTA (cm): X 0 a 4077 ao longo do bloco, como desenhado na F03/F05; Y 0 a 1217 de cima para baixo.
  Y = 0     fundos: escada e finais 01, 03, 05, 07
  Y = 1217  FACHADA 01: entrada e finais 02, 04, 06, 08
Referencial LOCAL da torre na cena (m), com origem no centro da caixa 4077 × 1217:
  x = (Y − 608,5) / 100     z = −(X − 2038,5) / 100
Para T01, T02 e T03 o local coincide com os eixos do mundo (planta girada 90° anti-horário no mapa chave). A T04 é a
mesma planta girada 180° (90° horário no mapa chave). Nenhuma torre é espelhada (F02, mapa chave).
"""

CX, CY = 2038.5, 608.5


def local(X, Y):
    return [round((Y - CY) / 100, 4), round(-(X - CX) / 100, 4)]


# Contorno do pavimento tipo T03/04 (F03), sentido horário na planta, começando no canto superior esquerdo.
CONTORNO_PLANTA = [
    (0, 0), (675, 0), (675, 40), (1609, 40), (1609, 139), (1860, 139), (1860, 15), (2228, 15),
    (2228, 139), (2468, 139), (2468, 40), (3402, 40), (3402, 0), (4077, 0),
    (4077, 357), (3796, 357), (3796, 860), (4077, 860), (4077, 1217),
    (3402, 1217), (3402, 1178), (2468, 1178), (2468, 1079), (2217, 1079), (2217, 957),
    (1860, 957), (1860, 1079), (1609, 1079), (1609, 1178), (675, 1178), (675, 1217),
    (0, 1217), (0, 860), (281, 860), (281, 357), (0, 357),
]

# Níveis (F04/F06, iguais nas duas tipologias), em metros sobre o 0,00 local dos cortes.
NIVEIS = {'piso_terreo': 0.10, 'entre_pisos': 2.70, 'pavimentos': 8, 'laje_cobertura': 21.70, 'topo_platibanda': 22.90,
          'piso_caixa': 24.20, 'topo_nucleo': 27.60, 'para_raios': 29.04, 'fonte': 'F04/F06 cortes AA e BB', 'status': 'confirmado'}

# Janelas da FACHADA 01 (F04 elevação 01, confirmadas ±2 cm): (final, código, X0, X1, largura × altura em m, peitoril).
# O lado dos fundos repete as faixas de X (rótulos JC na planta; sem elevação desenhada: provisório).
JANELAS_LONGAS = [
    (2, 'JC05', 71, 220, 1.50, 1.20, 1.11), (2, 'JC01', 303, 382, 0.80, 0.80, 1.52), (2, 'JC04', 483, 603, 1.20, 1.20, 1.11),
    (2, 'JC03', 695, 813, 1.20, 1.20, 1.11),
    (4, 'JC03', 866, 984, 1.20, 1.20, 1.11), (4, 'JC18', 1067, 1245, 1.80, 1.50, 0.81), (4, 'JC04', 1393, 1510, 1.20, 1.20, 1.11),
    (4, 'JC30', 1609, 1732, 1.25, 1.50, 0.81),
    (6, 'JC30', 2345, 2468, 1.25, 1.50, 0.81), (6, 'JC04', 2565, 2684, 1.20, 1.20, 1.11), (6, 'JC18', 2831, 3010, 1.80, 1.50, 0.81),
    (6, 'JC03', 3093, 3212, 1.20, 1.20, 1.11),
    (8, 'JC03', 3264, 3383, 1.20, 1.20, 1.11), (8, 'JC04', 3475, 3594, 1.20, 1.20, 1.11), (8, 'JC01', 3696, 3775, 0.80, 0.80, 1.52),
    (8, 'JC05', 3857, 4006, 1.50, 1.20, 1.11),
]
# Faixa de X de cada par de unidades ao longo do bloco (paredes de divisa em 834–845 e 3232–3243; núcleo 1860–2228).
FAIXA_UNIDADE = {1: (0, 834), 2: (0, 834), 3: (845, 1860), 4: (845, 1860), 5: (2228, 3232), 6: (2217, 3232), 7: (3243, 4077), 8: (3243, 4077)}


def arestas():
    """Arestas do contorno no referencial local, já no sentido em que a normal (direção × vertical) aponta para fora."""
    pts = [local(X, Y) for X, Y in CONTORNO_PLANTA]
    area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1])) / 2
    plano = list(CONTORNO_PLANTA)
    if area > 0:  # a cena quer o sentido em que (direção × cima) aponta para fora: área assinada negativa em (x, z)
        pts.reverse(); plano.reverse()
    return pts, plano


def _aresta_de(plano, X0, X1, lado):
    """Índice da aresta paralela a X (na planta) do lado pedido que contém [X0, X1]; s medido a partir do 1º vértice."""
    n = len(plano)
    for i in range(n):
        (xa, ya), (xb, yb) = plano[i], plano[(i + 1) % n]
        if ya != yb:
            continue
        if (lado == 'frente') != (ya > CY):
            continue
        lo, hi = min(xa, xb), max(xa, xb)
        if lo - 1 <= X0 and X1 <= hi + 1:
            s0 = abs(X0 - xa) if xa <= xb else abs(xa - X1)
            return i, s0 / 100
    raise ValueError(f'sem aresta para {X0}-{X1} ({lado})')


def _aresta_ponta(plano, Y0, Y1, Xparede):
    n = len(plano)
    for i in range(n):
        (xa, ya), (xb, yb) = plano[i], plano[(i + 1) % n]
        if xa != xb or xa != Xparede:
            continue
        lo, hi = min(ya, yb), max(ya, yb)
        if lo - 1 <= Y0 and Y1 <= hi + 1:
            s0 = abs(Y0 - ya) if ya <= yb else abs(ya - Y1)
            return i, s0 / 100
    raise ValueError(f'sem aresta na ponta X={Xparede} para {Y0}-{Y1}')


def tipologia(nome):
    pts, plano = arestas()
    t0102 = nome == 'T0102'
    vaos = []

    def vao(face, s, l, peitoril, h, pavs, **k):
        vaos.append({'face': face, 's': round(s, 3), 'l': round(l, 3), 'peitoril': peitoril, 'h': h, 'pavs': pavs, **k})

    todos = list(range(1, 9))
    for final, cod, X0, X1, l, h, pe in JANELAS_LONGAS:
        for lado, fin in (('frente', final), ('fundos', final - 1)):
            loggia = t0102 and cod == 'JC18'
            if loggia:
                # T01/02, finais 03 a 06: loggia de 2,30 m (Z +0,60 a +2,60) nos pavimentos 2 a 8; JC18 só no térreo (F06).
                Xl0, Xl1 = (1066, 1295) if X0 < CX else (2780, 3009)
                i, s = _aresta_de(plano, Xl0, Xl1, lado)
                vao(i, s, 2.29, 0.60, 2.00, todos[1:], tipo='loggia', codigo='P14', final=fin,
                    fonte='F06 elev. 01' if lado == 'frente' else 'F05 planta (espelho)', status='confirmado' if lado == 'frente' else 'provisorio')
                Xt0, Xt1 = (1091, 1269) if X0 < CX else (2804, 2985)
                i, s = _aresta_de(plano, Xt0, Xt1, lado)
                vao(i, s, (Xt1 - Xt0) / 100, pe, h, [1], tipo='janela', codigo=cod, final=fin, fonte='F05 planta térreo', status='confirmado' if lado == 'frente' else 'provisorio')
                continue
            i, s = _aresta_de(plano, X0, X1, lado)
            vao(i, s, (X1 - X0) / 100, pe, h, todos, tipo='janela', codigo=cod, final=fin,
                fonte=('F06' if t0102 else 'F04') + ' elev. 01' if lado == 'frente' else ('F05' if t0102 else 'F03') + ' planta (rótulos JC)',
                status='confirmado' if lado == 'frente' else 'provisorio')
    # Núcleo na Fachada 01: JC20 do hall (pav. 2 a 8) e porta de entrada P11 no térreo, X 2093–2212.
    i, s = _aresta_de(plano, 2093, 2212, 'frente')
    vao(i, s, 1.19, 0.81, 1.50, todos[1:], tipo='janela', codigo='JC20', final=None, fonte='F04/F06 elev. 01', status='confirmado')
    vao(i, s, 1.20, 0.0, 2.10, [1], tipo='porta', codigo='P11', final=None, fonte='F04/F06 elev. 01', status='confirmado')
    # Escada (fundos): JC23 1,00 × 0,80 por pavimento, centrada na caixa da escada; peitoril provisório.
    i, s = _aresta_de(plano, 1994, 2094, 'fundos')
    vao(i, s, 1.00, 1.08, 0.80, todos, tipo='janela', codigo='JC23', final=None, fonte='F03/F05 planta + corte BB', status='provisorio')

    # Pontas (empenas), na parede do fundo da reentrância X = 281 (e 3796): duas aberturas por pavimento.
    extras = {}
    for Xp, finais in ((281, (1, 2)), (3796, (7, 8))):
        for (Y0, Y1), fin in zip(((364, 543), (672, 851)), finais):
            i, s = _aresta_ponta(plano, Y0, Y1, Xp)
            if t0102:
                # T01/02: porta P14 para a varanda (pav. 2 a 8). No térreo a sala avança até o plano da varanda.
                vao(i, s, 1.79, 0.0, 2.10, todos[1:], tipo='porta-varanda', codigo='P14', final=fin, fonte='F05/F06', status='confirmado')
            else:
                vao(i, s, 1.79, 1.11, 1.20, todos, tipo='janela', codigo='JC18*', final=fin, fonte='F04 elev. 02',
                    status='divergente', obs='planta F03 rotula JC18 (1,797 × 1,467); a elevação desenha 180 × 120. Térreo: planta mostra P14 para o pátio.')
    if t0102:
        # Varandas de 1,95 × 0,90 (pav. 2 a 8), guarda-corpo cheio até 0,60 e esbelto até 1,20; térreo: sala avança.
        extras['varandas'] = []
        for Xp, sinal in ((281, -1), (3796, 1)):
            for (Y0, Y1) in ((357, 551), (664, 859)):
                a, b = local(Xp, Y0), local(Xp + sinal * 101, Y1)
                extras['varandas'].append({'ret': [a, b], 'pavs': todos[1:], 'peitoril_cheio': 0.60, 'guarda': 1.20,
                                           'fonte': 'F05 planta tipo; F06 elev. 02 e corte AA', 'status': 'confirmado (geometria); material provisório'})
        extras['terreo_avanco'] = []
        for Xp, sinal in ((281, -1), (3796, 1)):
            for (Y0, Y1) in ((357, 551), (664, 859)):
                a, b = local(Xp, Y0), local(Xp + sinal * 101, Y1)
                extras['terreo_avanco'].append({'ret': [a, b], 'porta': {'l': 1.79, 'h': 2.28}, 'fonte': 'F05 planta térreo; F06 elev. 02', 'status': 'confirmado'})
    else:
        # Pátios privativos do térreo nas pontas (≈ 2,81 × 2,46 cada), fechados na face externa; altura sem fonte.
        extras['patios'] = []
        for Xp, sinal in ((0, 1), (4077, -1)):
            for (Y0, Y1) in ((357, 603), (614, 860)):
                extras['patios'].append({'linha': [local(Xp, Y0), local(Xp, Y1)], 'altura': 1.10, 'fonte': 'F03 planta térreo',
                                         'status': 'provisorio', 'obs': 'fechamento em linha dupla; altura e material não informados'})

    return {
        'id': nome, 'provisorio': False,
        'contorno': pts,
        'vaos': vaos,
        'niveis': NIVEIS,
        'nucleo': {'ret': [local(1860, 15), local(2228, 957)], 'base': 21.70, 'topo': 27.60, 'fonte': 'F03/F05 barrilete e caixa d’água; cortes', 'status': 'confirmado'},
        'marquise': {'ret': [local(2037, 957), local(2217, 1077)], 'z0': 2.69, 'z1': 2.99, 'fonte': 'F03 planta + F04 elev. 01', 'status': 'confirmado'},
        'telhado': {'material': 'telha de fibrocimento', 'inclinacao': 0.10, 'calha_x': round((600 - CY) / 100, 3),
                    'fonte': 'F03/F05 planta de cobertura ("INC: 9% a 12%", calha central)', 'status': 'confirmado'},
        'caixas_unidade': {f: [local(a, 0)[1], local(b, 0)[1]] for f, (a, b) in FAIXA_UNIDADE.items()},
        **extras,
        'fonte': ('F05/F06' if t0102 else 'F03/F04') + ' (plantas e elevações)',
        'cores_status': 'provisorio — elevações sem materiais nem cores; cores pelas fotos de 2023',
    }


# Níveis do térreo (F02, cortes 1:200) e rotação de cada torre (F02, mapa chave).
TORRES = [
    {'id': 'T01', 'bloco': 1, 'tipo': 'T0102', 'rotacao': 0, 'piso_terreo': 580.50, 'piso_fonte': 'F02 corte BB′', 'piso_status': 'confirmado'},
    {'id': 'T02', 'bloco': 2, 'tipo': 'T0102', 'rotacao': 0, 'piso_terreo': 580.50, 'piso_fonte': 'F02 corte AA′ (BB′ indica 580,25)', 'piso_status': 'divergente'},
    {'id': 'T03', 'bloco': 3, 'tipo': 'T0304', 'rotacao': 0, 'piso_terreo': 580.08, 'piso_fonte': 'F02 corte AA′', 'piso_status': 'confirmado'},
    {'id': 'T04', 'bloco': 4, 'tipo': 'T0304', 'rotacao': 180, 'piso_terreo': 579.60, 'piso_fonte': 'F02 corte AA′', 'piso_status': 'confirmado'},
]


def unidades(tipos):
    """256 unidades: bloco, pavimento, final, apartamento, face e posição (no referencial local da torre).

    Face e posição vêm do rótulo "UNIDADE FINAL 0X" escrito nas plantas (F03/F05), nunca da sequência de janelas.
    Lado: finais pares na FACHADA 01 (entrada), ímpares nos fundos; 01/02 e 07/08 têm também a ponta (empena).
    O número do apartamento (pavimento × 100 + final, térreo = 1º pavimento) está escrito no quadro APTO × VAGA da F01
    (101 a 808 em cada torre); a foto do hall do 8º andar do bloco 04 (portas 801/802) é coerente com isso.
    """
    out = []
    for t in TORRES:
        tp = tipos[t['tipo']]
        for pav in range(1, 9):
            piso = NIVEIS['piso_terreo'] + (pav - 1) * NIVEIS['entre_pisos']
            for final in range(1, 9):
                lado = 'frente' if final % 2 == 0 else 'fundos'
                z0, z1 = tp['caixas_unidade'][final]
                janelas = [v for v in tp['vaos'] if v.get('final') == final and pav in v['pavs']]
                faces = sorted({v['face'] for v in janelas})
                ponta = None if final in (3, 4, 5, 6) else ('ponta-01' if final in (1, 2) else 'ponta-07')
                out.append({
                    'id': f"B{t['bloco']}-{pav * 100 + final}", 'bloco': t['bloco'], 'torre': t['id'], 'pavimento': pav,
                    'final': f'{final:02d}', 'apto': str(pav * 100 + final),
                    'face': lado, 'ponta': ponta, 'faces_contorno': faces,
                    'z_local': [round(min(z0, z1), 3), round(max(z0, z1), 3)],
                    'y': [round(piso, 2), round(piso + NIVEIS['entre_pisos'], 2)],
                    'tipo_area': 'A' if final in (1, 2, 7, 8) else 'B',
                    'pne_adaptavel': t['bloco'] == 1 and pav in (7, 8) and final in (1, 2, 7, 8),
                    'fonte_posicao': ('F05' if t['tipo'] == 'T0102' else 'F03') + ' (rótulo FINAL 0X na planta) + F02 (mapa chave)',
                    'status_posicao': 'confirmado',
                    'fonte_numero': 'F01 (quadro APTO × VAGA por torre: 101 a 808) + F04/F06 ("1º PAVIMENTO (TÉRREO)")',
                    'status_numero': 'confirmado',
                })
    return out


if __name__ == '__main__':
    import json
    tipos = {k: tipologia(k) for k in ('T0102', 'T0304')}
    u = unidades(tipos)
    print(len(u), 'unidades;', len({x['id'] for x in u}), 'ids únicos;', sum(1 for x in u if x['pne_adaptavel']), 'PNE')
    for k, tp in tipos.items():
        print(k, len(tp['contorno']), 'vértices;', len(tp['vaos']), 'vãos')
    print(json.dumps(u[0], ensure_ascii=False))
