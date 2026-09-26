import os
import joblib
import pandas as pd
import numpy as np
from sklearn.model_selection import train_test_split, StratifiedKFold
from sklearn.metrics import (
    classification_report,
    roc_auc_score,
    confusion_matrix,
    average_precision_score,
    roc_curve
)
import lightgbm as lgb

def train_model(
    data_path="ml/data/dataset_arriendos_morosidad_60k.csv",
    model_output_path="ml/models/modelo_morosidad_lightgbm.pkl",
    metadata_output_path="ml/models/modelo_metadata.joblib"
):
    print("=" * 60, flush=True)
    print("Iniciando entrenamiento del modelo de morosidad con LightGBM", flush=True)
    print("=" * 60, flush=True)

    # 1. Cargar datos
    if not os.path.exists(data_path):
        raise FileNotFoundError(f"No se encontró el dataset en: {data_path}")

    print(f"Cargando dataset desde: {data_path}", flush=True)
    df = pd.read_csv(data_path)
    print(f"Dimensiones del dataset: {df.shape[0]} filas x {df.shape[1]} columnas", flush=True)

    # 2. Definición de Features y Target
    target_col = "morosidad_6m"
    drop_cols = ["id_contrato", target_col]
    feature_cols = [c for c in df.columns if c not in drop_cols]
    
    # Identificar columnas categóricas para LightGBM
    categorical_cols = ["comuna", "region", "tipo_propiedad"]
    for col in categorical_cols:
        df[col] = df[col].astype("category")

    X = df[feature_cols]
    y = df[target_col]

    morosos_total = y.sum()
    print(f"Distribución del target: {morosos_total} morosos ({morosos_total/len(y)*100:.2f}%) / {len(y)-morosos_total} cumplidores")

    # 3. Partición Train / Test estratificada (80% Train, 20% Test)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.20, random_state=42, stratify=y
    )
    print(f"Conjunto de entrenamiento: {X_train.shape[0]} registros")
    print(f"Conjunto de prueba (Test):  {X_test.shape[0]} registros")

    # 4. Configuración del clasificador LightGBM
    # Se ajustan hiperparámetros para evitar overfitting y manejar desbalance nativo
    scale_pos_weight = (len(y_train) - y_train.sum()) / y_train.sum()
    print(f"Peso asignado a la clase minoritaria (scale_pos_weight): {scale_pos_weight:.2f}", flush=True)

    clf = lgb.LGBMClassifier(
        objective="binary",
        boosting_type="gbdt",
        n_estimators=150,
        learning_rate=0.05,
        num_leaves=20,
        max_depth=5,
        min_data_in_leaf=35,
        scale_pos_weight=scale_pos_weight,
        subsample=0.85,
        colsample_bytree=0.85,
        random_state=42,
        n_jobs=2,
        verbose=-1
    )

    # 5. Validación Cruzada Estratificada (5-Fold CV) sobre Train
    print("\n--- Ejecutando Validación Cruzada Estratificada (5 Folds) ---", flush=True)
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    cv_scores = []
    
    for fold, (train_idx, val_idx) in enumerate(cv.split(X_train, y_train), 1):
        X_tr, y_tr = X_train.iloc[train_idx], y_train.iloc[train_idx]
        X_va, y_va = X_train.iloc[val_idx], y_train.iloc[val_idx]
        
        clf.fit(X_tr, y_tr)
        val_preds_prob = clf.predict_proba(X_va)[:, 1]
        auc_fold = roc_auc_score(y_va, val_preds_prob)
        cv_scores.append(auc_fold)
        print(f"  Fold {fold}/5 completado -> ROC-AUC: {auc_fold:.4f}", flush=True)

    print(f"\nROC-AUC Promedio (5-Fold CV): {np.mean(cv_scores):.4f} (+/- {np.std(cv_scores):.4f})", flush=True)

    # 6. Entrenamiento en todo el conjunto de Train
    print("\nEntrenando modelo final sobre conjunto de entrenamiento completo...")
    clf.fit(X_train, y_train)

    # 7. Evaluación en conjunto de Test (datos nunca vistos)
    print("\n" + "=" * 60)
    print("EVALUACIÓN EN CONJUNTO DE PRUEBA (TEST SET)")
    print("=" * 60)
    
    y_test_pred_prob = clf.predict_proba(X_test)[:, 1]
    # Usamos threshold ajustado o estándar 0.50
    y_test_pred = (y_test_pred_prob >= 0.50).astype(int)

    test_auc = roc_auc_score(y_test, y_test_pred_prob)
    test_pr_auc = average_precision_score(y_test, y_test_pred_prob)
    
    print(f"ROC-AUC Test:        {test_auc:.4f}")
    print(f"PR-AUC (Avg Prec):   {test_pr_auc:.4f}")
    print("\nMatriz de Confusión:")
    cm = confusion_matrix(y_test, y_test_pred)
    print(f"  Verdaderos Negativos (Cumplen predichos como Cumplen): {cm[0, 0]}")
    print(f"  Falsos Positivos     (Cumplen predichos como Morosos): {cm[0, 1]}")
    print(f"  Falsos Negativos     (Morosos no detectados):          {cm[1, 0]}")
    print(f"  Verdaderos Positivos (Morosos detectados con éxito):   {cm[1, 1]}")

    print("\nReporte de Clasificación:")
    print(classification_report(y_test, y_test_pred, target_names=["Al día (0)", "Moroso (1)"]))

    # 8. Importancia de las Variables (Feature Importance)
    importances = clf.feature_importances_
    fi_df = pd.DataFrame({
        "Feature": feature_cols,
        "Importancia": importances
    }).sort_values(by="Importancia", ascending=False)
    
    print("Top 10 Variables más influyentes en el Scoring de Morosidad:")
    for idx, row in fi_df.head(10).iterrows():
        print(f"  - {row['Feature']:25}: {row['Importancia']}")

    # 9. Guardar artefactos (.pkl y metadatos)
    os.makedirs(os.path.dirname(os.path.abspath(model_output_path)), exist_ok=True)
    
    # Guardar modelo en formato PKL
    joblib.dump(clf, model_output_path)
    print(f"\nModelo exportado exitosamente como .pkl en:\n  -> {model_output_path}")

    # Guardar metadatos complementarios (features, categorías, métricas)
    metadata = {
        "model_type": "LightGBM Classifier",
        "features": feature_cols,
        "categorical_features": categorical_cols,
        "metrics": {
            "cv_roc_auc_mean": float(np.mean(cv_scores)),
            "cv_roc_auc_std": float(np.std(cv_scores)),
            "test_roc_auc": float(test_auc),
            "test_pr_auc": float(test_pr_auc)
        },
        "comunas": list(df["comuna"].cat.categories),
        "regiones": list(df["region"].cat.categories),
        "tipos_propiedad": list(df["tipo_propiedad"].cat.categories)
    }
    joblib.dump(metadata, metadata_output_path)
    print(f"Metadatos guardados en:\n  -> {metadata_output_path}")
    print("=" * 60)

if __name__ == "__main__":
    train_model()
