"""
Planes iniciales de Nua (los del mockup de la consola, anexos/mockup/consola/datos.js). Los precios y
límites siguen pendientes de decisión (plan, sección 10.2, punto 7): se cambian desde el admin de
Django (después, desde la consola). Solo datos: lo usan la migración 0005 y seed_core_data.py.
"""

INITIAL_PLANS = [
    # code, name, kind, price_uf, max_properties, max_users, max_storage_mb, includes_risk, is_offered
    ('independiente', 'Independiente', 'natural', '0.80', 25, None, 2048, False, True),
    ('independiente-plus', 'Independiente Plus', 'natural', '1.40', 80, None, 5120, True, True),
    ('corredora', 'Corredora', 'legal', '2.50', 150, 6, 10240, True, True),
    ('corredora-pro', 'Corredora Pro', 'legal', '4.50', 400, 15, 25600, True, True),
    ('piloto', 'Piloto UAT 2026', 'legal', '0.00', 100, 5, 5120, True, False),
]

# Las corredoras que ya existen al migrar quedan al día en el plan más amplio de su tipo, para no
# quitarles funciones ni dejarlas sobre un límite.
EXISTING_ORGANIZATIONS_PLAN = {'natural': 'independiente-plus', 'legal': 'corredora-pro'}


def plan_rows():
    keys = ('code', 'name', 'organization_kind', 'price_uf', 'max_properties', 'max_users', 'max_storage_mb',
            'includes_risk', 'is_offered')
    return [dict(zip(keys, row)) for row in INITIAL_PLANS]
