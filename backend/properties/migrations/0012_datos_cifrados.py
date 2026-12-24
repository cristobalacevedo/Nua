"""Antecedentes crediticios y resultado de las evaluaciones de riesgo, cifrados en reposo (RNF01)."""
import core.fields
from django.db import migrations

from core.migration_utils import encrypt_columns

encrypt, decrypt = encrypt_columns('properties', {'RiskAssessment': ('inputs', 'score', 'probability', 'level', 'rent_to_income', 'factors',
                                        'recommendation')})


class Migration(migrations.Migration):

    dependencies = [
        ('properties', '0011_canon_uf'),
    ]

    operations = [
        migrations.AlterField(
            model_name='historicalriskassessment',
            name='factors',
            field=core.fields.EncryptedJSONField(default=list),
        ),
        migrations.AlterField(
            model_name='historicalriskassessment',
            name='inputs',
            field=core.fields.EncryptedJSONField(),
        ),
        migrations.AlterField(
            model_name='historicalriskassessment',
            name='level',
            field=core.fields.EncryptedCharField(max_length=10),
        ),
        migrations.AlterField(
            model_name='historicalriskassessment',
            name='probability',
            field=core.fields.EncryptedFloatField(),
        ),
        migrations.AlterField(
            model_name='historicalriskassessment',
            name='recommendation',
            field=core.fields.EncryptedTextField(),
        ),
        migrations.AlterField(
            model_name='historicalriskassessment',
            name='rent_to_income',
            field=core.fields.EncryptedFloatField(),
        ),
        migrations.AlterField(
            model_name='historicalriskassessment',
            name='score',
            field=core.fields.EncryptedFloatField(),
        ),
        migrations.AlterField(
            model_name='riskassessment',
            name='factors',
            field=core.fields.EncryptedJSONField(default=list),
        ),
        migrations.AlterField(
            model_name='riskassessment',
            name='inputs',
            field=core.fields.EncryptedJSONField(),
        ),
        migrations.AlterField(
            model_name='riskassessment',
            name='level',
            field=core.fields.EncryptedCharField(max_length=10),
        ),
        migrations.AlterField(
            model_name='riskassessment',
            name='probability',
            field=core.fields.EncryptedFloatField(),
        ),
        migrations.AlterField(
            model_name='riskassessment',
            name='recommendation',
            field=core.fields.EncryptedTextField(),
        ),
        migrations.AlterField(
            model_name='riskassessment',
            name='rent_to_income',
            field=core.fields.EncryptedFloatField(),
        ),
        migrations.AlterField(
            model_name='riskassessment',
            name='score',
            field=core.fields.EncryptedFloatField(),
        ),
        migrations.RunPython(encrypt, decrypt),
    ]
