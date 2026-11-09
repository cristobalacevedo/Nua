import hashlib
import os
import logging
import joblib
import pandas as pd
from django.conf import settings

logger = logging.getLogger(__name__)

# Comuna usada cuando el request no la envía. Debe existir en los datos de entrenamiento.
DEFAULT_COMUNA = "Santiago"

class ScoringService:
    _instance = None
    _model = None
    _metadata = None

    _comuna_region_map = None

    @classmethod
    def get_comuna_region_map(cls):
        if cls._comuna_region_map is None:
            cls._comuna_region_map = {}
            try:
                from core.models import Town
                for t in Town.objects.select_related('region').all():
                    if t.region:
                        cls._comuna_region_map[t.name] = t.region.name
            except Exception:
                pass

            if not cls._comuna_region_map:
                json_path = os.path.join(os.path.dirname(__file__), "data", "chile_regions_towns.json")
                if os.path.exists(json_path):
                    import json
                    with open(json_path, 'r', encoding='utf-8') as f:
                        data = json.load(f)
                        for reg in data:
                            for c in reg.get("comunas", []):
                                cls._comuna_region_map[c] = reg["name"]
        return cls._comuna_region_map

    @classmethod
    def get_instance(cls):
        if cls._instance is None:
            cls._instance = cls()
            cls._instance._load_model()
        return cls._instance

    def _load_model(self):
        base_dir = getattr(settings, 'BASE_DIR', None)
        if base_dir:
            model_path = os.path.join(base_dir, 'ml', 'models', 'modelo_morosidad_lightgbm.pkl')
            metadata_path = os.path.join(base_dir, 'ml', 'models', 'modelo_metadata.joblib')
        else:
            model_path = os.path.abspath('ml/models/modelo_morosidad_lightgbm.pkl')
            metadata_path = os.path.abspath('ml/models/modelo_metadata.joblib')

        if not os.path.exists(model_path):
            raise FileNotFoundError(f"No se encontró el modelo en: {model_path}")

        self._model = joblib.load(model_path)
        if os.path.exists(metadata_path):
            self._metadata = joblib.load(metadata_path)
        else:
            self._metadata = {}
        # Versión del modelo para las evaluaciones guardadas (B7): el tipo y un hash corto del
        # archivo, que cambia cada vez que se reentrena.
        with open(model_path, 'rb') as model_file:
            digest = hashlib.sha256(model_file.read()).hexdigest()[:12]
        self.model_version = f"{self._metadata.get('model_type', 'LightGBM')} {digest}"

        logger.info(f"Modelo LightGBM cargado exitosamente desde: {model_path}")

    def get_known_categories(self) -> dict:
        """
        Valores categóricos con que se entrenó el modelo, leídos de modelo_metadata.joblib.
        Un conjunto vacío significa que no hay metadata disponible para validar ese campo.
        """
        meta = self._metadata or {}
        return {
            "comuna": set(meta.get("comunas", [])),
            "region": set(meta.get("regiones", [])),
            "tipo_propiedad": set(meta.get("tipos_propiedad", [])),
        }

    def predict(self, data: dict) -> dict:
        """
        Ejecuta la inferencia sobre un diccionario de datos del contrato y postulante.
        """
        if self._model is None:
            self._load_model()

        comuna = data.get("comuna", DEFAULT_COMUNA)
        region = data.get("region")
        if not region:
            comuna_map = self.get_comuna_region_map()
            region = comuna_map.get(comuna, "Región Metropolitana de Santiago")

        tipo_propiedad = data.get("tipo_propiedad", "Departamento")
        monto_arriendo = int(data.get("monto_arriendo_clp", 450000))
        sueldo_liquido = int(data.get("sueldo_liquido_clp", 1500000))

        # Evitar división por cero
        if sueldo_liquido <= 0:
            sueldo_liquido = 1

        ratio_arriendo_sueldo = round(monto_arriendo / sueldo_liquido, 4)
        duracion_meses = int(data.get("duracion_meses", 12))
        edad = int(data.get("edad_arrendatario", 35))
        antiguedad = int(data.get("antiguedad_laboral_meses", 24))
        morosidad_previa = int(data.get("morosidad_previa_dicom", 0))
        atrasos_6m = int(data.get("atrasos_ultimos_6m", 0))
        dias_atraso = float(data.get("dias_atraso_promedio", 0.0))

        row_df = pd.DataFrame([{
            "comuna": comuna,
            "region": region,
            "tipo_propiedad": tipo_propiedad,
            "monto_arriendo_clp": monto_arriendo,
            "sueldo_liquido_clp": sueldo_liquido,
            "ratio_arriendo_sueldo": ratio_arriendo_sueldo,
            "duracion_meses": duracion_meses,
            "edad_arrendatario": edad,
            "antiguedad_laboral_meses": antiguedad,
            "morosidad_previa_dicom": morosidad_previa,
            "atrasos_ultimos_6m": atrasos_6m,
            "dias_atraso_promedio": dias_atraso
        }])

        for col in ["comuna", "region", "tipo_propiedad"]:
            row_df[col] = row_df[col].astype("category")

        # Inferencia
        delinquency_prob = float(self._model.predict_proba(row_df)[0][1])
        # Score de 0 a 100 (100 = menor riesgo / mayor solvencia)
        risk_score = round(max(0.0, min(100.0, (1.0 - delinquency_prob) * 100)), 1)

        # Determinar nivel de riesgo
        if risk_score >= 70.0:
            risk_level = "Bajo"
            risk_color = "success"
        elif risk_score >= 40.0:
            risk_level = "Medio"
            risk_color = "warning"
        else:
            risk_level = "Alto"
            risk_color = "error"

        # Factores de riesgo detectados
        risk_factors = []
        ratio_pct = ratio_arriendo_sueldo * 100
        if ratio_arriendo_sueldo > 0.40:
            risk_factors.append({
                "severity": "high",
                "message": f"Carga financiera crítica: el canon representa el {ratio_pct:.1f}% del ingreso neto (máx recomendado: 30%)."
            })
        elif ratio_arriendo_sueldo > 0.33:
            risk_factors.append({
                "severity": "medium",
                "message": f"Carga financiera ajustada: el canon representa el {ratio_pct:.1f}% del sueldo."
            })

        if morosidad_previa == 1:
            risk_factors.append({
                "severity": "high",
                "message": "Registra antecedentes comerciales de morosidad previa (Boletín Comercial / DICOM)."
            })

        if atrasos_6m >= 2:
            risk_factors.append({
                "severity": "high" if atrasos_6m >= 3 else "medium",
                "message": f"Historial reciente con {atrasos_6m} cuotas pagadas con atraso en los últimos 6 meses."
            })

        if dias_atraso >= 10:
            risk_factors.append({
                "severity": "medium",
                "message": f"Días de atraso promedio elevado ({dias_atraso:.1f} días tras vencimiento)."
            })

        if antiguedad < 6:
            risk_factors.append({
                "severity": "medium",
                "message": f"Baja estabilidad laboral: solo {antiguedad} meses de antigüedad en el empleo actual."
            })

        if not risk_factors:
            risk_factors.append({
                "severity": "low",
                "message": "Perfil financiero y laboral sólido, sin antecedentes negativos."
            })

        # Recomendación automatizada para el corredor
        if risk_level == "Bajo":
            recommendation = "Postulante con excelente solvencia y bajo riesgo de impago. Se sugiere aprobación estándar del contrato."
        elif risk_level == "Medio":
            recommendation = "Riesgo moderado. Se recomienda solicitar codeudor solidario (aval) con ingresos demostrables superiores a 3 veces el arriendo o solicitar doble mes de garantía."
        else:
            recommendation = "Riesgo crítico de morosidad. Se aconseja rechazar la postulación o exigir un aval altamente calificado sin antecedentes comerciales y con ingresos de al menos 4 veces el valor del arriendo."

        return {
            "risk_score": risk_score,
            "delinquency_probability": round(delinquency_prob, 4),
            "delinquency_percentage": round(delinquency_prob * 100, 2),
            "risk_level": risk_level,
            "risk_color": risk_color,
            "is_high_risk": delinquency_prob >= 0.50,
            "ratio_arriendo_sueldo": ratio_arriendo_sueldo,
            "ratio_percentage": round(ratio_pct, 2),
            "risk_factors": risk_factors,
            "recommendation": recommendation,
            "evaluated_features": {
                "comuna": comuna,
                "region": region,
                "tipo_propiedad": tipo_propiedad,
                "monto_arriendo_clp": monto_arriendo,
                "sueldo_liquido_clp": sueldo_liquido,
                "duracion_meses": duracion_meses,
                "edad_arrendatario": edad,
                "antiguedad_laboral_meses": antiguedad,
                "morosidad_previa_dicom": bool(morosidad_previa),
                "atrasos_ultimos_6m": atrasos_6m,
                "dias_atraso_promedio": dias_atraso
            }
        }
