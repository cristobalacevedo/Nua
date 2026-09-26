import joblib
import pandas as pd

def test_inference():
    model_path = "ml/models/modelo_morosidad_lightgbm.pkl"
    metadata_path = "ml/models/modelo_metadata.joblib"

    # Cargar modelo y metadatos
    model = joblib.load(model_path)
    metadata = joblib.load(metadata_path)

    print("Modelo cargado exitosamente.")
    print("Features esperadas:", metadata["features"])

    # Caso 1: Arrendatario de bajo riesgo (Solvente, sin DICOM, arriendo 25% sueldo)
    postulante_bueno = pd.DataFrame([{
        "comuna": "Providencia",
        "region": "Región Metropolitana",
        "tipo_propiedad": "Departamento",
        "monto_arriendo_clp": 650000,
        "sueldo_liquido_clp": 2600000,
        "ratio_arriendo_sueldo": 0.25,
        "duracion_meses": 12,
        "edad_arrendatario": 34,
        "antiguedad_laboral_meses": 40,
        "morosidad_previa_dicom": 0,
        "atrasos_ultimos_6m": 0,
        "dias_atraso_promedio": 0.0
    }])

    # Caso 2: Arrendatario de alto riesgo (Sueldo ajustado 48%, DICOM previo, atrasos previos)
    postulante_riesgoso = pd.DataFrame([{
        "comuna": "Estación Central",
        "region": "Región Metropolitana",
        "tipo_propiedad": "Departamento",
        "monto_arriendo_clp": 380000,
        "sueldo_liquido_clp": 780000,
        "ratio_arriendo_sueldo": 0.4871,
        "duracion_meses": 12,
        "edad_arrendatario": 26,
        "antiguedad_laboral_meses": 4,
        "morosidad_previa_dicom": 1,
        "atrasos_ultimos_6m": 3,
        "dias_atraso_promedio": 18.5
    }])

    for df_case in [postulante_bueno, postulante_riesgoso]:
        for col in metadata["categorical_features"]:
            df_case[col] = df_case[col].astype("category")

    prob_bueno = model.predict_proba(postulante_bueno)[0][1]
    prob_malo = model.predict_proba(postulante_riesgoso)[0][1]

    print("\n--- RESULTADOS DE PRUEBA DE INFERENCIA ---")
    print(f"Caso 1 (Solvente):  Probabilidad de Morosidad = {prob_bueno * 100:.2f}% | Clasificación = {'Moroso' if prob_bueno >= 0.5 else 'Al día'}")
    print(f"Caso 2 (Riesgoso):  Probabilidad de Morosidad = {prob_malo * 100:.2f}% | Clasificación = {'Moroso' if prob_malo >= 0.5 else 'Al día'}")

if __name__ == "__main__":
    test_inference()
