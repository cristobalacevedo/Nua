import csv
import json
import math
import random
import os

def generate_rental_dataset(num_records=60000, output_path="ml/data/dataset_arriendos_morosidad_60k.csv", seed=42):
    random.seed(seed)

    # Cargar las 16 regiones y 345 comunas de Chile
    json_path = os.path.join(os.path.dirname(__file__), "ml", "data", "chile_regions_towns.json")
    if os.path.exists(json_path):
        with open(json_path, "r", encoding="utf-8") as f:
            regions_data = json.load(f)
    else:
        # Fallback si no existe el JSON
        regions_data = [
            {"id": 7, "name": "Región Metropolitana de Santiago", "comunas": ["Santiago Centro", "Providencia", "Las Condes", "Ñuñoa", "San Miguel", "La Florida", "Maipú", "Estación Central", "Macul", "Vitacura"]},
            {"id": 6, "name": "Región de Valparaíso", "comunas": ["Viña del Mar", "Valparaíso", "Concón", "Quilpué"]},
            {"id": 11, "name": "Región del Biobío", "comunas": ["Concepción", "San Pedro de la Paz", "Chiguayante"]},
        ]

    # Precios base por región y comunas premium
    PREMIUM_COMUNAS = {
        "Vitacura": (1200000, 280000),
        "Las Condes": (980000, 220000),
        "Lo Barnechea": (1150000, 260000),
        "Providencia": (700000, 130000),
        "La Reina": (750000, 140000),
        "Ñuñoa": (550000, 95000),
        "Concón": (640000, 110000),
        "Viña del Mar": (500000, 95000),
        "Antofagasta": (590000, 110000),
        "Chicureo (Colina)": (1100000, 250000),
    }

    # Asignar peso poblacional (la RM concentra más arriendos, seguida de Valparaíso, Biobío, etc.)
    all_pairs = []
    for reg in regions_data:
        r_name = reg["name"]
        is_rm = "Metropolitana" in r_name
        is_valpo = "Valparaíso" in r_name
        is_biobio = "Biobío" in r_name
        is_norte = any(x in r_name for x in ["Antofagasta", "Tarapacá"])

        if is_rm:
            base_p, std_p = 440000, 90000
            weight = 4  # Más contratos en RM
        elif is_valpo:
            base_p, std_p = 420000, 80000
            weight = 2
        elif is_biobio:
            base_p, std_p = 400000, 75000
            weight = 2
        elif is_norte:
            base_p, std_p = 480000, 95000
            weight = 1
        else:
            base_p, std_p = 370000, 65000
            weight = 1

        for c_name in reg["comunas"]:
            if c_name in PREMIUM_COMUNAS:
                p_base, p_std = PREMIUM_COMUNAS[c_name]
            else:
                p_base, p_std = base_p, std_p
            
            for _ in range(weight):
                all_pairs.append((c_name, r_name, p_base, p_std))

    fieldnames = [
        "id_contrato",
        "comuna",
        "region",
        "tipo_propiedad",
        "monto_arriendo_clp",
        "sueldo_liquido_clp",
        "ratio_arriendo_sueldo",
        "duracion_meses",
        "edad_arrendatario",
        "antiguedad_laboral_meses",
        "morosidad_previa_dicom",
        "atrasos_ultimos_6m",
        "dias_atraso_promedio",
        "morosidad_6m"  # Variable objetivo (Target: 0 = Al día, 1 = Moroso >=30 días)
    ]

    rows = []
    morosos_count = 0
    duraciones_opciones = [12, 12, 12, 12, 24, 24, 6, 36]
    tipos_propiedad = ["Departamento", "Departamento", "Departamento", "Casa"]

    for i in range(1, num_records + 1):
        contrato_id = f"CTR-{i:06d}"
        
        comuna, region, precio_base, precio_std = random.choice(all_pairs)
        tipo_prop = random.choice(tipos_propiedad)
        
        arriendo = int(random.gauss(precio_base, precio_std))
        arriendo = max(150000, min(arriendo, 3500000))
        arriendo = (arriendo // 5000) * 5000
        
        duracion = random.choice(duraciones_opciones)
        edad = int(random.gauss(37, 10))
        edad = max(18, min(edad, 75))
        
        max_antiguedad = max(6, (edad - 18) * 12)
        antiguedad = int(random.expovariate(1.0 / 30.0))
        antiguedad = max(1, min(antiguedad, max_antiguedad))
        
        perfil_riesgo_inicial = random.random()
        if perfil_riesgo_inicial < 0.12:
            multiplicador = random.uniform(1.6, 2.5)
            dicom_prob = 0.35
        elif perfil_riesgo_inicial < 0.30:
            multiplicador = random.uniform(2.5, 3.2)
            dicom_prob = 0.10
        else:
            multiplicador = random.uniform(3.2, 5.5)
            dicom_prob = 0.03
            
        sueldo = int(arriendo * multiplicador)
        sueldo = (sueldo // 10000) * 10000
        sueldo = max(450000, sueldo)
        
        ratio = round(arriendo / sueldo, 4)
        morosidad_previa = 1 if random.random() < dicom_prob else 0
        
        if morosidad_previa == 1 or ratio > 0.40:
            atrasos = random.choices([0, 1, 2, 3, 4, 5], weights=[0.25, 0.25, 0.20, 0.15, 0.10, 0.05])[0]
        else:
            atrasos = random.choices([0, 1, 2], weights=[0.85, 0.12, 0.03])[0]
            
        if atrasos == 0:
            dias_atraso_prom = 0.0
        else:
            dias_atraso_prom = round(random.uniform(2.0, 8.0) * atrasos, 1)
            
        # Score logístico latente
        z = -4.2
        if ratio > 0.45:
            z += 2.6
        elif ratio > 0.38:
            z += 1.6
        elif ratio > 0.32:
            z += 0.8
        else:
            z -= 0.6
            
        if morosidad_previa == 1:
            z += 2.1
            
        if atrasos >= 3:
            z += 2.3
        elif atrasos >= 1:
            z += 0.9
            
        if dias_atraso_prom > 15:
            z += 1.4
            
        if antiguedad < 6:
            z += 0.9
        elif antiguedad > 36:
            z -= 0.7
            
        if edad < 25:
            z += 0.4
        elif edad > 45:
            z -= 0.3
            
        z += random.gauss(0, 0.5)
        prob_morosidad = 1.0 / (1.0 + math.exp(-z))
        
        target = 1 if random.random() < prob_morosidad else 0
        if target == 1:
            morosos_count += 1
            
        rows.append({
            "id_contrato": contrato_id,
            "comuna": comuna,
            "region": region,
            "tipo_propiedad": tipo_prop,
            "monto_arriendo_clp": arriendo,
            "sueldo_liquido_clp": sueldo,
            "ratio_arriendo_sueldo": ratio,
            "duracion_meses": duracion,
            "edad_arrendatario": edad,
            "antiguedad_laboral_meses": antiguedad,
            "morosidad_previa_dicom": morosidad_previa,
            "atrasos_ultimos_6m": atrasos,
            "dias_atraso_promedio": dias_atraso_prom,
            "morosidad_6m": target
        })

    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    with open(output_path, mode="w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    pct_morosos = (morosos_count / num_records) * 100
    print(f"Dataset generado exitosamente en: {output_path}")
    print(f"Total registros: {num_records}")
    print(f"Total morosos (target=1): {morosos_count} ({pct_morosos:.2f}%)")
    print(f"Total cumplidores (target=0): {num_records - morosos_count} ({100 - pct_morosos:.2f}%)")

if __name__ == "__main__":
    import sys
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 60000
    out = sys.argv[2] if len(sys.argv) > 2 else "ml/data/dataset_arriendos_morosidad_60k.csv"
    generate_rental_dataset(num_records=n, output_path=out)
