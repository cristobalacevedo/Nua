"""
Verifica que cada defecto corregido (DEF-xx) tiene una prueba que lo detecta (anexos/plan-pruebas-automatizadas.md,
sección 7.2): vuelve a introducir el defecto en el código, corre solo las pruebas etiquetadas con ese DEF (deben
fallar) y deja el archivo como estaba. Antes corre las mismas pruebas sin tocar nada (deben pasar).

    py -3 tools/verificar_defectos.py              # todos (Windows; en Linux o macOS, python3)
    py -3 tools/verificar_defectos.py DEF-03 DEF-07

Requiere el stack de desarrollo levantado (las del backend corren con docker compose exec) y el node_modules del
frontend. Mientras corre, el backend de desarrollo recarga el código mutado: no uses la app a la vez. Solo
biblioteca estándar. Sale con 1 si un defecto no se detecta o si una prueba falla sin mutar.
"""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# (DEF, defecto que se vuelve a introducir, lado, archivo, texto actual, texto con el defecto, todas las veces)
# En el frontend, el último campo es el archivo de pruebas donde está la etiqueta.
MUTATIONS = [
    ('DEF-01', 'cualquiera asigna cualquier rol', 'backend', 'accounts/permissions.py',
     '    return rank == TOP_RANK or ROLE_RANK.get(role, 0) < rank', '    return True', None),
    ('DEF-02', 'catálogos globales escribibles', 'backend', 'core/viewsets.py',
     'permission_classes = [*ORGANIZATION_PERMISSIONS, NuaCatalogReadOnly]', 'permission_classes = [*ORGANIZATION_PERMISSIONS]', None),
    ('DEF-02', 'notificaciones de todos', 'backend', 'core/views.py',
     'return Notification.objects.filter(user=self.request.user)', 'return Notification.objects.all()', None),
    ('DEF-03', 'sin revisar la disponibilidad con la fila bloqueada', 'backend', 'properties/views.py',
     '            if (not property_obj.active or not property_obj.available\n'
     '                    or self._other_active_rentals(property_obj).exists()):', '            if False:', None),
    ('DEF-03', 'condiciones del contrato editables', 'backend', 'properties/serializers.py',
     '            self._validate_immutable_terms(attrs)', '            pass', None),
    ('DEF-03', 'pagos cobrados borrables', 'backend', 'properties/signals.py',
     '    if instance.payment_date is not None:\n        raise ProtectedError(', '    if False:\n        raise ProtectedError(', None),
    ('DEF-04', 'RUT sin formato canónico', 'backend', 'people/serializers.py',
     '        return format_rut(value)', '        return value', None),
    ('DEF-05', 'fecha de pago futura', 'backend', 'properties/serializers.py',
     "raise serializers.ValidationError('La fecha de pago no puede ser futura.')", 'pass', None),
    ('DEF-05', 'fecha de gasto futura', 'backend', 'properties/serializers.py',
     "raise serializers.ValidationError('La fecha del gasto no puede ser futura.')", 'pass', None),
    ('DEF-06', 'tasa con lo pagado de otros meses', 'backend', 'properties/views.py',
     "        total_collected = month['paid'] or 0",
     '        total_collected = amount_sum(payments.filter(payment_date__gte=month_start, payment_date__lt=next_month_start))', None),
    ('DEF-06', 'meses en inglés', 'backend', 'core/dates.py',
     '    return MONTHS_ES_SHORT[month - 1]', "    return date(2000, month, 1).strftime('%b')", None),
    ('DEF-06', 'mes en UTC', 'backend', 'properties/views.py',
     'today = timezone.localdate()', 'today = timezone.now().date()', 'all'),
    ('DEF-07', 'evalúa con datos inventados', 'frontend', 'src/components/risk/RiskPanel.tsx',
     'const output = await predict.mutateAsync(input);',
     'const output = await predict.mutateAsync({ ...EMPTY_SCORING_INPUT, monto_arriendo_clp: 450000, sueldo_liquido_clp: 1500000 });',
     'src/components/risk/RiskPanel.test.tsx'),
    ('DEF-07', 'no parte con los datos del contrato', 'frontend', 'src/components/risk/RiskPanel.tsx',
     'if (open) setInput((current) => ({ ...current, ...contract.values }));', 'if (open) setInput((current) => current);',
     'src/components/risk/RiskPanel.test.tsx'),
    ('DEF-08', 'la lista queda dentro del panel animado', 'frontend', 'src/components/ui/Autocomplete.tsx',
     '? createPortal(', '? ((node: any) => node)(', 'src/components/ui/__tests__/Kit.test.tsx'),
    ('DEF-11', 'pesos recalculados desde la UF guardada', 'frontend', 'src/utils/property.ts',
     'if (priceUf != null && (p.is_uf || priceClp == null)) {', 'if (priceUf != null) {', 'src/utils/property.test.ts'),
    ('DEF-12', 'sin conexión no vuelve a revisar', 'frontend', 'src/components/LoginForm.tsx',
     'const timer = window.setInterval(() => checkAPI(false), RECHECK_MS);', 'const timer = 0;',
     'src/components/__tests__/LoginForm.test.tsx'),
    ('DEF-13', 'id entero en la API', 'backend', 'core/public_ids.py',
     "            fields['id'] = serializers.UUIDField(source=PUBLIC_ID_FIELD, read_only=True)", '            pass', None),
    ('DEF-17', 'evalúa un sueldo de $1', 'backend', 'ml/serializers.py',
     '        min_value=MIN_SALARY_CLP,', '        min_value=1,', None),
    ('DEF-17', 'evalúa días de atraso sin cuotas atrasadas', 'backend', 'ml/serializers.py',
     '        if days > 0 and not late:', '        if False:', None),
    ('DEF-17', 'el formulario no revisa la coherencia', 'frontend', 'src/pages/scoring/RiskPage.tsx',
     'const invalid = scoringInputError(input);', 'const invalid = null as { message: string } | null;',
     'src/pages/scoring/RiskPage.test.tsx'),
    ('DEF-18', 'UF sin respaldo guardado', 'backend', 'core/uf_utils.py',
     "    quote = _quote_from(last, day) if last is not None else {'value': None, 'date': None, 'stale': False}",
     "    quote = {'value': None, 'date': None, 'stale': False}", None),
    ('DEF-19', 'los archivos se entregan sin sesión', 'backend', 'organizations/files.py',
     "    renderer_classes = [JSONRenderer, AnyRenderer]\n",
     "    renderer_classes = [JSONRenderer, AnyRenderer]\n    permission_classes = []\n", None),
    ('DEF-20', 'access de 7 días', 'backend', 'nua_backend/settings.py',
     "timedelta(minutes=int(os.getenv('ACCESS_TOKEN_MINUTES', '15')))", 'timedelta(days=7)', None),
    ('DEF-20', 'el refresh usado sigue sirviendo', 'backend', 'nua_backend/settings.py',
     "    'BLACKLIST_AFTER_ROTATION': True,", "    'BLACKLIST_AFTER_ROTATION': False,", None),
    ('DEF-20', 'el access vencido cierra la sesión sin renovarla', 'frontend', 'src/utils/api.ts',
     'if (config && sent && !config._retried)', 'if (config && sent && config._retried)', 'src/utils/api.test.ts'),
    ('DEF-23', 'e2e_setup sin la cuenta de invitado', 'backend', 'organizations/management/commands/e2e_setup.py',
     "    'invitado': ('GUEST', 'Inés', 'Invitada E2E', 15000005),\n", '', None),
    ('DEF-24', 'la ficha 404 invita a reintentar', 'frontend', 'src/utils/apiErrors.ts',
     'return isNotFound(error)', 'return false', 'src/pages/person/PeoplePage.integration.test.tsx'),
    ('DEF-25', 'el ingreso lleva siempre al Resumen', 'frontend', 'src/components/LoginForm.tsx',
     'const destination = safeReturnPath(params.get(RETURN_PARAM)) ?? "/dashboard";', 'const destination = "/dashboard";',
     'src/components/__tests__/LoginForm.test.tsx'),
    ('DEF-25', 'el 401 no recuerda la página', 'frontend', 'src/utils/api.ts',
     'const destination = loginPath(hadSession ? "expirada" : null, window.location);',
     'const destination = hadSession ? "/login?motivo=expirada" : "/login";', 'src/utils/api.test.ts'),
    ('DEF-26', 'Riesgo ofrece guardar en solo lectura', 'frontend', 'src/pages/scoring/RiskPage.tsx',
     '  if (!canWrite)\n    return (', '  if (false)\n    return (', 'src/pages/scoring/RiskPage.test.tsx'),
    ('DEF-27', 'dos filtros seguidos se pisan', 'frontend', 'src/hooks/useUrlState.ts',
     'new URLSearchParams(pendingWrite?.before === now ? pendingWrite.after : now)', 'new URLSearchParams(now)',
     'src/hooks/useUrlState.test.tsx'),
    ('DEF-28', 'el RUT conserva el cero a la izquierda', 'frontend', 'src/utils/RUTValidator.ts',
     '.slice(0, -1).replace(/^0+(?=\\d)/, "");', '.slice(0, -1);', 'src/utils/RUTValidator.shared.test.ts'),
    ('DEF-29', 'Escape cierra los dos diálogos', 'frontend', 'src/components/ui/Dialog.tsx',
     '      if (openDialogs[openDialogs.length - 1] !== id) return;\n', '', 'src/components/ui/__tests__/Kit.test.tsx'),
    ('DEF-30', 'se acepta una UF infinita o NaN', 'backend', 'core/uf_utils.py',
     'if not math.isfinite(value) or value <= 0:', 'if value <= 0:', None),
    ('DEF-31', 'la frase de Pagos dice «hay ninguna pagada»', 'frontend', 'src/pages/rental/PaymentsPage.tsx',
     'if (state.paidCount) parts.push(countWords(state.paidCount, "pagada", "pagadas", { feminine: true }));',
     'parts.push(state.paidCount ? countWords(state.paidCount, "pagada", "pagadas", { feminine: true }) : "ninguna pagada");',
     'src/pages/rental/PaymentsPage.test.tsx'),
    ('DEF-34', 'la primera línea de una glosa centrada se pega al movimiento anterior', 'backend', 'reconciliation/pdf.py',
     '                above.append(text)', '                movements and movements[-1].update(description=text)', None),
]


def run_tests(side, tag, test_file):
    if side == 'backend':
        command = ['docker', 'compose', 'exec', '-T', 'backend', 'python', 'manage.py', 'test', '--tag', tag,
                   '--noinput', '--keepdb']
        cwd, shell, prefixes = ROOT, False, ('Ran ', 'OK', 'FAILED')
    else:
        command = f'npx vitest run {test_file} -t "{tag}"'
        cwd, shell, prefixes = ROOT / 'frontend', True, ('Tests ',)
    result = subprocess.run(command, cwd=cwd, shell=shell, capture_output=True, text=True, encoding='utf-8',
                            errors='replace')
    lines = [line.strip() for line in (result.stdout + result.stderr).splitlines()]
    return result.returncode, ' | '.join(line for line in lines if line.startswith(prefixes))


def mutate(path, old, new, every):
    """Devuelve el contenido original y escribe el mutado (respeta CRLF)."""
    original = path.read_bytes()
    text = original.decode('utf-8')
    newline = '\r\n' if '\r\n' in text else '\n'
    text = text.replace('\r\n', '\n')
    count = text.count(old)
    if count == 0 or (count > 1 and every != 'all'):
        raise ValueError(f'el texto aparece {count} veces en {path.relative_to(ROOT)}: actualiza la mutación')
    path.write_bytes(text.replace(old, new).replace('\n', newline).encode('utf-8'))
    return original


def main(selected):
    mutations = [m for m in MUTATIONS if not selected or m[0] in selected]
    ok = True
    print('Sin mutar (deben pasar):')
    for tag, side, test_file in dict.fromkeys((m[0], m[2], m[6] if m[2] == 'frontend' else None) for m in mutations):
        code, summary = run_tests(side, tag, test_file)
        ok &= code == 0
        print(f'  {tag:<7} {"pasa" if code == 0 else "FALLA"}  {summary}', flush=True)
    print('Con el defecto (deben fallar):')
    for tag, label, side, rel, old, new, extra in mutations:
        path = ROOT / side / rel
        try:
            original = mutate(path, old, new, extra)
        except ValueError as error:
            ok = False
            print(f'  {tag:<7} {label}: {error}', flush=True)
            continue
        try:
            code, summary = run_tests(side, tag, extra if side == 'frontend' else None)
        finally:
            path.write_bytes(original)
        ok &= code != 0
        print(f'  {tag:<7} {"detectado" if code else "NO DETECTADO"}  {label}  ({summary})', flush=True)
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main(set(sys.argv[1:])))
