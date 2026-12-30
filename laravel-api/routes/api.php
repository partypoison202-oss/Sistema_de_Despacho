<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\API\DespachoController;
use App\Http\Controllers\API\AuthController;
use App\Http\Controllers\API\UserController;
use App\Http\Controllers\API\ReporteController;
use App\Http\Controllers\API\ConductorController;
use App\Http\Controllers\API\ManiobristaController;
use App\Http\Controllers\ChecklistController;
use App\Http\Controllers\API\PlataformaController;
use App\Http\Controllers\API\TitanController;
use App\Http\Controllers\API\TitanReporteController;
use App\Http\Controllers\API\SiniestroController;
use App\Http\Controllers\API\AtencionMedicaController;
use App\Http\Controllers\API\MantenimientoReporteController;
use App\Http\Controllers\API\ReservaController;
use App\Http\Controllers\API\HistorialOperativoController;
use App\Http\Controllers\API\BitacoraController;
use App\Http\Controllers\API\InfraccionController;
use App\Http\Controllers\API\RutaController;
use App\Http\Controllers\ObservacionCatalogoController;

use Illuminate\Support\Facades\Schema;
use Illuminate\Database\Schema\Blueprint;

Route::get('/fix-manana-table', function() {
    if (!Schema::hasTable('informacion_operativa_manana')) {
        Schema::create('informacion_operativa_manana', function (Blueprint $table) {
            $table->id();
            $table->foreignId('unidad_id')->constrained('unidades');
            $table->string('ruta', 20)->nullable();
            $table->string('numero_tarjeton', 20)->nullable();
            $table->string('nombre_conductor', 200)->nullable();
            $table->string('tipo', 50)->nullable();
            $table->string('estatus', 20)->nullable();
            $table->string('falla', 50)->nullable();
            $table->integer('corridas')->nullable();
            $table->string('ciclo', 10)->nullable();
            $table->string('motivo', 50)->nullable();
            $table->string('hora_programada', 20)->nullable();
            $table->string('hora_salida', 20)->nullable();
            $table->string('acople', 50)->nullable();
            $table->string('cambio_desde', 50)->nullable();
            $table->string('cambio_motivo', 200)->nullable();
            $table->string('motivo_estatus', 200)->nullable();
            $table->text('observaciones')->nullable();
            $table->string('tarjeton_maniobrista', 50)->nullable()->default('');
            $table->string('nombre_maniobrista', 200)->nullable()->default('');
            $table->timestamp('fecha_registro')->nullable()->useCurrent();
        });
        return 'Tabla informacion_operativa_manana creada con éxito.';
    }
    return 'La tabla ya existe.';
});

Route::get('/fix-findesemana-tables', function() {
    $diasFinSemana = ['sabado', 'domingo', 'lunes', 'festivo'];
    $creadas = [];
    foreach ($diasFinSemana as $dia) {
        $tableName = 'informacion_operativa_' . $dia;
        if (!Schema::hasTable($tableName)) {
            Schema::create($tableName, function (Blueprint $table) {
                $table->id();
                $table->foreignId('unidad_id')->constrained('unidades');
                $table->string('ruta', 20)->nullable();
                $table->string('numero_tarjeton', 20)->nullable();
                $table->string('nombre_conductor', 200)->nullable();
                $table->string('tipo', 50)->nullable();
                $table->string('estatus', 20)->nullable();
                $table->string('falla', 50)->nullable();
                $table->integer('corridas')->nullable();
                $table->string('ciclo', 10)->nullable();
                $table->string('motivo', 50)->nullable();
                $table->string('hora_programada', 20)->nullable();
                $table->string('hora_salida', 20)->nullable();
                $table->string('acople', 50)->nullable();
                $table->string('cambio_desde', 50)->nullable();
                $table->string('cambio_motivo', 200)->nullable();
                $table->string('motivo_estatus', 200)->nullable();
                $table->text('observaciones')->nullable();
                // Columnas de mantenimiento
                $table->string('folio_mantenimiento', 50)->nullable();
                $table->date('fecha_folio_mantenimiento')->nullable();
                
                $table->boolean('patio_norte')->default(false);
                
                $table->string('tarjeton_maniobrista', 50)->nullable()->default('');
                $table->string('nombre_maniobrista', 200)->nullable()->default('');
                $table->timestamp('fecha_registro')->nullable()->useCurrent();
            });
            $creadas[] = $tableName;
        }
    }
    
    // Opcional: Eliminar la tabla de fin de semana genérica si existe
    if (Schema::hasTable('informacion_operativa_findesemana')) {
        Schema::dropIfExists('informacion_operativa_findesemana');
    }

    if (empty($creadas)) return 'Las 3 tablas ya existen.';
    return 'Tablas creadas con éxito: ' . implode(', ', $creadas);
});

Route::get('/fix-add-patio-norte', function() {
    $tables = [
        'informacion_operativa',
        'informacion_operativa_manana',
        'informacion_operativa_sabado',
        'informacion_operativa_domingo',
        'informacion_operativa_lunes',
        'informacion_operativa_festivo'
    ];
    $added = [];
    foreach ($tables as $t) {
        if (Schema::hasTable($t) && !Schema::hasColumn($t, 'patio_norte')) {
            Schema::table($t, function (Blueprint $table) {
                $table->boolean('patio_norte')->default(false);
            });
            $added[] = $t;
        }
    }
    return empty($added) ? 'La columna patio_norte ya existe en todas las tablas.' : 'Columna agregada a: ' . implode(', ', $added);
});

Route::get('/fix-add-itinerario-and-hora-desincorporacion', function() {
    $tables = [
        'informacion_operativa',
        'informacion_operativa_manana',
        'informacion_operativa_sabado',
        'informacion_operativa_domingo',
        'informacion_operativa_lunes',
        'informacion_operativa_festivo',
        'programacion_inicial',
        'historial_operativo',
    ];
    $added = [];
    foreach ($tables as $t) {
        if (Schema::hasTable($t)) {
            Schema::table($t, function (Blueprint $table) use ($t, &$added) {
                if (!Schema::hasColumn($t, 'itinerario')) {
                    $table->boolean('itinerario')->default(false);
                    $added[] = "{$t}.itinerario";
                }
                if (!Schema::hasColumn($t, 'hora_incorporacion')) {
                    $table->string('hora_incorporacion', 20)->nullable();
                    $added[] = "{$t}.hora_incorporacion";
                }
                if (!Schema::hasColumn($t, 'hora_desincorporacion')) {
                    $table->string('hora_desincorporacion', 20)->nullable();
                    $added[] = "{$t}.hora_desincorporacion";
                }
            });
        }
    }
    return empty($added) ? 'Las columnas itinerario, hora_incorporacion y hora_desincorporacion ya existen en todas las tablas.' : 'Columnas agregadas a: ' . implode(', ', $added);
});

Route::get('/api/fix-data', function() {
    try {
        $dsn = "pgsql:host=ep-small-cloud-ay6nitqn-pooler.c-5.us-east-2.aws.neon.tech;port=5432;dbname=neondb;sslmode=require";
        $user = "neondb_owner";
        $password = "npg_gcJSlU0a3feO";
        $pdo = new \PDO($dsn, $user, $password, [\PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION]);

        $jsonStr = file_get_contents('/tmp/usuarios_clean.json');
        $usuarios = json_decode($jsonStr, true);
        
        $rolesCache = [];
        $stmtRoles = $pdo->query("SELECT id, nombre FROM roles");
        while ($row = $stmtRoles->fetch(\PDO::FETCH_ASSOC)) {
            $rolesCache[strtoupper(trim($row['nombre']))] = $row['id'];
        }

        $inserted = 0;
        $updated = 0;

        foreach ($usuarios as $u) {
            $rolExcel = strtoupper(trim($u['Rol Asignado']));
            if (!isset($rolesCache[$rolExcel])) {
                // Si no existe, default LECTURA o el ID 2
                $rolId = $rolesCache['LECTURA'] ?? 2;
            } else {
                $rolId = $rolesCache[$rolExcel];
            }

            $nombre = trim($u['Nombre Completo']);
            $usuario = trim($u['Usuario']);
            $contrasenaRaw = trim($u['Contraseña']);
            $estatus = strtoupper(trim($u['Estatus'])) === 'ACTIVO' ? 'true' : 'false';
            
            // Laravel usa bcrypt
            $hashedPassword = password_hash($contrasenaRaw, PASSWORD_BCRYPT);

            // Verificar si el usuario ya existe
            $stmtCheck = $pdo->prepare("SELECT id FROM usuarios WHERE usuario = ?");
            $stmtCheck->execute([$usuario]);
            if ($row = $stmtCheck->fetch(\PDO::FETCH_ASSOC)) {
                // Actualizar
                $stmtUpd = $pdo->prepare("UPDATE usuarios SET nombre_completo = ?, contrasena = ?, rol_id = ?, activo = ? WHERE id = ?");
                $stmtUpd->execute([$nombre, $hashedPassword, $rolId, $estatus, $row['id']]);
                $updated++;
            } else {
                // Insertar
                $stmtIns = $pdo->prepare("INSERT INTO usuarios (nombre_completo, usuario, contrasena, rol_id, activo, fecha_creacion, fecha_actualizacion) VALUES (?, ?, ?, ?, ?, NOW(), NOW())");
                $stmtIns->execute([$nombre, $usuario, $hashedPassword, $rolId, $estatus]);
                $inserted++;
            }
        }

        return response()->json([
            'message' => 'Importación exitosa',
            'insertados' => $inserted,
            'actualizados' => $updated
        ]);
    } catch (\Throwable $e) {
        return response()->json(['error' => $e->getMessage()]);
    }
});


Route::post('/login', [AuthController::class, 'login'])->name('login');
Route::get('/sistema/pantalla-carga', [AuthController::class, 'estadoPantallaCarga']);
Route::get('/sistema/escala-grises', [AuthController::class, 'estadoEscalaGrises']);
Route::get('/reporte/general', [ReporteController::class, 'reporteGeneral']);
Route::get('/justificantes/{filename}', [ConductorController::class, 'servirJustificante']);
Route::get('/unidades/version', [DespachoController::class, 'getVersionUnidades']);

// Rutas que requieren autenticación con Sanctum
Route::middleware('auth:sanctum')->group(function () {
    Route::get('/observaciones-catalogo', [ObservacionCatalogoController::class, 'index']);
    // Auth
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me']);
    Route::post('/heartbeat', [AuthController::class, 'heartbeat']);
    Route::post('/sistema/pantalla-carga', [AuthController::class, 'togglePantallaCarga']);
    Route::post('/sistema/escala-grises', [AuthController::class, 'toggleEscalaGrises']);

    // Gestión de Usuarios
    Route::get('/users/roles', [UserController::class, 'roles']);
    Route::get('/users/status-online', [UserController::class, 'onlineStatuses']);
    Route::get('/users', [UserController::class, 'index']);
    Route::post('/users', [UserController::class, 'store']);
    Route::put('/users/{id}', [UserController::class, 'update']);
    Route::delete('/users/{id}', [UserController::class, 'destroy']);
    Route::post('/users/{id}/cerrar-sesion', [UserController::class, 'cerrarSesion']);

    // Gestión del Catálogo de Rutas
    Route::get('/rutas', [RutaController::class, 'index']);
    Route::post('/rutas', [RutaController::class, 'store']);
    Route::put('/rutas/{id}', [RutaController::class, 'update']);
    Route::delete('/rutas/{id}', [RutaController::class, 'destroy']);

    // Gestión de Despacho
    Route::get('/reservas/autorizadas', [ReservaController::class, 'getReservasPorFecha']);
    Route::post('/reservas/autorizadas', [ReservaController::class, 'syncReservas']);
    
    Route::get('/despacho/rutas', [DespachoController::class, 'obtenerRutas']);
    Route::post('/despacho/actualizar-ruta', [DespachoController::class, 'actualizarRuta']);
    Route::get('/despacho/hoy', [DespachoController::class, 'obtenerDatosHoy']);
    Route::get('/despacho/inicio-hoy', [DespachoController::class, 'obtenerInicioHoy']);
    Route::get('/despacho/manana', [DespachoController::class, 'obtenerDatosManana']);
    Route::get('/despacho/ciclos', [DespachoController::class, 'obtenerCiclos']);
    Route::get('/despacho/especifico/{dia}', [DespachoController::class, 'obtenerDatosEspecifico']);
    Route::post('/despacho/importar', [DespachoController::class, 'importar']);
    Route::post('/despacho/actualizar', [DespachoController::class, 'actualizar']);
    Route::post('/despacho/actualizar-manana', [DespachoController::class, 'actualizarManana']);
    Route::post('/despacho/ciclos', [DespachoController::class, 'guardarCiclos']);
    Route::post('/despacho/actualizar-especifico/{dia}', [DespachoController::class, 'actualizarEspecifico']);
    Route::post('/despacho/aplicar-cambio-dia', [DespachoController::class, 'aplicarCambioDia']);
    Route::post('/despacho/aplicar-cambio-especifico/{dia}', [DespachoController::class, 'aplicarCambioDiaEspecifico']);
    Route::post('/despacho/actualizar-adicionales', [DespachoController::class, 'actualizarAdicionales']);
    Route::post('/despacho/actualizar-tarjeton', [DespachoController::class, 'actualizarTarjeton']);
    Route::post('/despacho/actualizar-tarjeton-maniobrista', [DespachoController::class, 'actualizarTarjetonManiobrista']);
    Route::post('/despacho/actualizar-horas', [DespachoController::class, 'actualizarHoras']);
    Route::post('/despacho/cargar-programacion-excel', [DespachoController::class, 'cargarProgramacionExcel']);
    Route::post('/despacho/procesar-encierros', [DespachoController::class, 'procesarEncierrosManual']);
    Route::post('/despacho/validar', [DespachoController::class, 'validarDespacho']);
    Route::get('/despacho/catalogo/unidades', [DespachoController::class, 'obtenerCatalogoUnidades']);
    Route::get('/despacho/pendientes-mantenimiento', [DespachoController::class, 'obtenerPendientesMantenimiento']);
    Route::get('/despacho/conteo-unidades', [DespachoController::class, 'conteoUnidadesPorTipo']);
    Route::get('/despacho/conteo-unidades-encierro', [DespachoController::class, 'conteoUnidadesEncierro']);
    Route::post('/mantenimiento/guardar', [DespachoController::class, 'guardarMantenimiento']);
    Route::get('/mantenimiento/ultimo-registro/{eco}', [DespachoController::class, 'ultimoRegistroMantenimiento']);
    Route::post('/mantenimiento/asignar-incidencia', [DespachoController::class, 'asignarIncidencia']);
    Route::post('/mantenimiento/generar-folio', [DespachoController::class, 'generarFolioMantenimiento']);
    Route::get('/mantenimiento/reporte-combustible', [DespachoController::class, 'reporteCombustibleDiario']);
    Route::post('/mantenimiento/reporte-combustible', [DespachoController::class, 'registrarReporteCombustible']);
    Route::get('/combustible/cargas-diarias', [DespachoController::class, 'getCargasCombustibleDiarias']);
    Route::post('/combustible/guardar-masivo', [DespachoController::class, 'guardarCargasCombustibleMasivo']);
    Route::get('/combustible/resumen-semanal', [DespachoController::class, 'getResumenSemanalCombustible']);


    // Gestión de Conductores
    Route::get('/conductores', [ConductorController::class, 'index']);
    Route::get('/conductores/resumen-inasistencias', [ConductorController::class, 'resumenInasistencias']);
    Route::post('/conductores/limpiar-faltas-futuras', [ConductorController::class, 'limpiarFaltasFuturasRoute']);
    Route::get('/conductores/verificar-tarjeton/{tarjeton}', [ConductorController::class, 'verificarTarjeton']);
    Route::get('/conductores/{id}', [ConductorController::class, 'show']);
    Route::get('/conductores/{id}/historial-completo', [ConductorController::class, 'getHistorialCompleto']);
    Route::post('/conductores', [ConductorController::class, 'store']);
    Route::put('/conductores/{id}', [ConductorController::class, 'update']);
    Route::post('/conductores/{id}/foto', [ConductorController::class, 'uploadFoto']);
    Route::post('/conductores/{id}/qr', [ConductorController::class, 'uploadQr']);
    Route::post('/conductores/{id}/baja', [ConductorController::class, 'darDeBaja']);
    Route::post('/conductores/{id}/justificar-falta', [ConductorController::class, 'justificarFalta']);
    Route::post('/conductores/{id}/marcar-retardo', [ConductorController::class, 'marcarRetardo']);
    Route::post('/conductores/{id}/agregar-falta', [ConductorController::class, 'agregarFalta']);
    Route::post('/conductores/{id}/eliminar-falta', [ConductorController::class, 'eliminarFalta']);
    Route::post('/conductores/{id}/limpiar-duplicados', [ConductorController::class, 'limpiarFaltasDuplicadas']);
    Route::post('/conductores/limpiar-faltas-duplicadas', [ConductorController::class, 'limpiarTodasFaltasDuplicadas']);

    // Itinerario de Asistencias
    Route::get('/operadores/itinerario', [\App\Http\Controllers\API\ItinerarioController::class, 'getItinerario']);
    Route::post('/operadores/itinerario/asignar', [\App\Http\Controllers\API\ItinerarioController::class, 'asignarBloque']);

    // Gestión de Maniobristas
    Route::get('/maniobristas', [ManiobristaController::class, 'index']);
    Route::post('/maniobristas', [ManiobristaController::class, 'store']);
    Route::put('/maniobristas/{id}', [ManiobristaController::class, 'update']);
    Route::post('/maniobristas/{id}/baja', [ManiobristaController::class, 'darDeBaja']);

    // Rutas de Unidades
    Route::post('/unidades/cambiar-estatus', [DespachoController::class, 'cambiarEstatus']);
    Route::post('/unidades/encerrar', [DespachoController::class, 'registrarEncierro']);
    Route::get('/unidades/buscar-tarjeton/{tipo}/{tarjeton}', [DespachoController::class, 'buscarUnidadPorTarjeton']);
    Route::get('/unidades/detalle/{tipo}/{numeroEco}', [DespachoController::class, 'obtenerDetalleUnidad']);
    Route::get('/unidades/listar/{tipo}', [DespachoController::class, 'listarUnidadesPorTipo']);
    Route::get('/unidades/{tipo}', [DespachoController::class, 'obtenerPorTipo']);

    // ✅ NUEVA RUTA: unidades por ruta
    Route::get('/despacho/unidades-por-ruta/{tipo}/{ruta}', [DespachoController::class, 'unidadesPorRuta']);
    Route::get('/despacho/monitoreo-conductores/{tipo}', [DespachoController::class, 'monitoreoConductoresDia']);
    Route::get('/despacho/programacion-apertura/{tipo}', [DespachoController::class, 'obtenerProgramacionApertura']);

    // Rutas de reportes
    Route::get('/despacho/reporte-general', [ReporteController::class, 'generarReporteGeneralData']);
    Route::get('/despacho/reporte-unidades', [ReporteController::class, 'generarReporteUnidades']);

    // Checklist
    Route::post('/checklist', [ChecklistController::class, 'store']);
    Route::put('/checklist/{id}', [ChecklistController::class, 'update']);
    Route::get('/checklists', [ChecklistController::class, 'index']);

    // Historial Operativo
    Route::get('/historial-operativo/fechas', [HistorialOperativoController::class, 'getFechas']);
    Route::get('/historial-operativo/despacho/{fecha}', [HistorialOperativoController::class, 'getHistorialDespacho']);
    Route::get('/historial-operativo/encierro/{fecha}', [HistorialOperativoController::class, 'getHistorialEncierro']);
    Route::get('/historial-operativo/mantenimiento/{fecha}', [HistorialOperativoController::class, 'getHistorialMantenimiento']);
    Route::get('/historial-operativo/mantenimiento-folios', [HistorialOperativoController::class, 'getHistorialFolios']);
    Route::post('/historial-operativo/actualizar-folio', [HistorialOperativoController::class, 'actualizarFolioHistorico']);
    Route::get('/historial-operativo/auditoria-folios', [HistorialOperativoController::class, 'getAuditoriaFolios']);
    Route::get('/historial-operativo/expediente-unidad/{economico}', [HistorialOperativoController::class, 'getExpedienteUnidad']);
    Route::get('/historial-operativo/general/{fecha}', [HistorialOperativoController::class, 'getHistorialGeneral']);
    Route::get('/historial-operativo/mesa-control/{fecha}', [HistorialOperativoController::class, 'getHistorialMesaControl']);
    Route::get('/historial-operativo/programacion/{fecha}', [HistorialOperativoController::class, 'getHistorialProgramacion']);
    Route::get('/historial-operativo/relevos/{fecha}', [HistorialOperativoController::class, 'getHistorialRelevos']);
    Route::get('/historial-operativo/combustible/{fecha}', [HistorialOperativoController::class, 'getHistorialCombustible']);
    Route::post('/historial-operativo/editar-carga', [HistorialOperativoController::class, 'editarCargaCombustible']);
    Route::get('/historial-operativo/conductores', [HistorialOperativoController::class, 'getHistorialConductores']);
    Route::get('/historial-operativo/unidades', [HistorialOperativoController::class, 'getHistorialUnidades']);
    Route::get('/historial/unidades', [HistorialOperativoController::class, 'getHistorialUnidades']);
    Route::get('/historial-operativo/acciones/{fecha}', [HistorialOperativoController::class, 'getHistorialAcciones']);
    Route::get('/historial-operativo/alimentadoras-ayer', [HistorialOperativoController::class, 'getHistorialAlimentadorasAyer']);
    Route::get('/bitacoras-diarias', [\App\Http\Controllers\API\BitacorasCentroController::class, 'getBitacoras']);

    // Rutas para TITAN
    Route::get('/titan/notificaciones-pendientes', [TitanReporteController::class, 'notificacionesPendientes']);
    Route::get('/titan/unidades', [TitanController::class, 'getUnidadesOperacion']);
    Route::get('/titan/historico', [TitanController::class, 'getAllReportes']);
    Route::post('/titan/reporte', [TitanController::class, 'guardarReporte']);
    Route::get('/titan/{usuarioId}/reportes', [TitanReporteController::class, 'reportesPorTitan']);

    // Rutas para SINIESTROS (Consulta analítica, registro detallado, seguimiento y antecedentes)
    Route::get('/siniestros/dashboard', [SiniestroController::class, 'dashboard']);
    Route::get('/siniestros/catalogos', [SiniestroController::class, 'catalogos']);
    Route::get('/siniestros/conductor/{conductorId}', [SiniestroController::class, 'antecedentesConductor']);
    Route::post('/siniestros', [SiniestroController::class, 'store']);
    Route::put('/siniestros/{id}', [SiniestroController::class, 'update']);
    Route::post('/siniestros/{id}', [SiniestroController::class, 'update']); // Soporta multipart/form-data con fotos
    Route::delete('/siniestros/{id}', [SiniestroController::class, 'destroy']);
    Route::post('/siniestros/{id}/seguimientos', [SiniestroController::class, 'agregarSeguimiento']);

    // Rutas para ATENCIÓN MÉDICA
    Route::get('/atencion-medica', [AtencionMedicaController::class, 'index']);
    Route::get('/atencion-medica/catalogos', [AtencionMedicaController::class, 'catalogos']);
    Route::post('/atencion-medica/pacientes', [AtencionMedicaController::class, 'storePaciente']);
    Route::put('/atencion-medica/pacientes/{id}', [AtencionMedicaController::class, 'updatePaciente']);
    Route::delete('/atencion-medica/pacientes/{id}', [AtencionMedicaController::class, 'destroyPaciente']);
    Route::get('/atencion-medica/pacientes/{id}/seguimientos', [AtencionMedicaController::class, 'indexSeguimientos']);
    Route::post('/atencion-medica/pacientes/{id}/seguimientos', [AtencionMedicaController::class, 'storeSeguimiento']);
    Route::delete('/atencion-medica/seguimientos/{id}', [AtencionMedicaController::class, 'destroySeguimiento']);
    Route::get('/atencion-medica/citas', [AtencionMedicaController::class, 'indexCitas']);
    Route::post('/atencion-medica/citas', [AtencionMedicaController::class, 'storeCita']);
    Route::put('/atencion-medica/citas/{id}', [AtencionMedicaController::class, 'updateCita']);
    Route::delete('/atencion-medica/citas/{id}', [AtencionMedicaController::class, 'destroyCita']);
    Route::get('/atencion-medica/restricciones-activas', [AtencionMedicaController::class, 'restriccionesActivas']);

    // Rutas para PLATAFORMA
    Route::post('/plataforma/movimiento', [PlataformaController::class, 'registrarMovimiento']);

    // Rutas para BITACORA
    Route::get('/bitacoras', [BitacoraController::class, 'index']);
    Route::post('/bitacoras', [BitacoraController::class, 'store']);

    // RUTAS PARA AMONESTACIONES E INFRACCIONES
    Route::get('/infracciones/check/{placa}', [InfraccionController::class, 'checkPlaca']);
    Route::post('/infracciones/{id}/send-email', [InfraccionController::class, 'sendEmail']);
    Route::get('/infracciones', [InfraccionController::class, 'index']);
    Route::post('/infracciones', [InfraccionController::class, 'store']);


    // RUTA PARA EL ENVIO DE CORREOS DE PROGRAMACION DIARIA
    // ✅ NUEVA RUTA: envío de PDF a FORTALEZA
Route::post('/despacho/enviar-pdf-fortaleza', [\App\Http\Controllers\API\DespachoEmailController::class, 'enviarPdfFortaleza']);
});

// Rutas de setup (públicas, solo para desarrollo)
Route::get('/setup-titan', function () {
    try {
        \Illuminate\Support\Facades\DB::table('roles')->updateOrInsert(
            ['codigo' => 'TITAN'],
            ['nombre' => 'TITAN']
        );

        if (!\Illuminate\Support\Facades\Schema::hasTable('reportes_titan')) {
            \Illuminate\Support\Facades\Schema::create('reportes_titan', function (Illuminate\Database\Schema\Blueprint $table) {
                $table->id();
                $table->foreignId('unidad_id')->constrained('unidades');
                $table->foreignId('usuario_id')->constrained('usuarios');
                $table->string('intervalo')->nullable();
                $table->text('observaciones')->nullable();
                $table->string('tipo_evento'); // DESINCORPORACION, INCORPORACION, ACCIDENTE
                $table->string('corrida')->nullable();
                $table->string('hora_evento')->nullable();
                $table->string('ubicacion_gps')->nullable();
                $table->text('motivo_desincorporacion')->nullable();
                $table->string('accidente_dueno')->nullable();
                $table->string('accidente_vehiculo')->nullable();
                $table->string('accidente_placas')->nullable();
                $table->boolean('accidente_seguro')->nullable();
                $table->text('accidente_hechos')->nullable();
                $table->string('firma_particular')->nullable();
                $table->timestamps();
            });
        }

        if (!\Illuminate\Support\Facades\Schema::hasTable('reportes_titan_fotos')) {
            \Illuminate\Support\Facades\Schema::create('reportes_titan_fotos', function (Illuminate\Database\Schema\Blueprint $table) {
                $table->id();
                $table->foreignId('reporte_titan_id')->constrained('reportes_titan')->onDelete('cascade');
                $table->string('ruta_foto');
                $table->timestamps();
            });
        }

        return response()->json(['message' => 'TITAN setup completed successfully']);
    } catch (\Exception $e) {
        return response()->json(['error' => $e->getMessage()], 500);
    }
});

Route::get('/setup-plataforma', function () {
    try {
        \Illuminate\Support\Facades\DB::table('roles')->updateOrInsert(
            ['codigo' => 'PLATAFORMA'],
            ['nombre' => 'PLATAFORMA']
        );

        if (!\Illuminate\Support\Facades\Schema::hasTable('plataforma_movimientos')) {
            \Illuminate\Support\Facades\Schema::create('plataforma_movimientos', function (Illuminate\Database\Schema\Blueprint $table) {
                $table->id();
                $table->foreignId('unidad_id')->constrained('unidades');
                $table->foreignId('usuario_id')->constrained('usuarios');
                $table->string('tipo_movimiento');
                $table->string('estatus_anterior');
                $table->string('estatus_nuevo');
                $table->string('conductor_asignado')->nullable();
                $table->string('ruta_asignada')->nullable();
                $table->text('motivo')->nullable();
                $table->string('unidad_reemplazo')->nullable();
                $table->string('tarjeton_reemplazo')->nullable();
                $table->string('conductor_reemplazo')->nullable();
                $table->string('ruta_reemplazo')->nullable();
                $table->string('corrida_reemplazo')->nullable();
                $table->string('corridas_perdidas_reemplazo')->nullable();
                $table->string('corrida_perdida_otro')->nullable();
                $table->timestamps();
            });
        } else {
            $table = 'plataforma_movimientos';
            if (!\Illuminate\Support\Facades\Schema::hasColumn($table, 'unidad_reemplazo')) {
                \Illuminate\Support\Facades\Schema::table($table, function (\Illuminate\Database\Schema\Blueprint $table) {
                    $table->string('unidad_reemplazo')->nullable();
                });
            }
            if (!\Illuminate\Support\Facades\Schema::hasColumn($table, 'tarjeton_reemplazo')) {
                \Illuminate\Support\Facades\Schema::table($table, function (\Illuminate\Database\Schema\Blueprint $table) {
                    $table->string('tarjeton_reemplazo')->nullable();
                });
            }
            if (!\Illuminate\Support\Facades\Schema::hasColumn($table, 'conductor_reemplazo')) {
                \Illuminate\Support\Facades\Schema::table($table, function (\Illuminate\Database\Schema\Blueprint $table) {
                    $table->string('conductor_reemplazo')->nullable();
                });
            }
            if (!\Illuminate\Support\Facades\Schema::hasColumn($table, 'ruta_reemplazo')) {
                \Illuminate\Support\Facades\Schema::table($table, function (\Illuminate\Database\Schema\Blueprint $table) {
                    $table->string('ruta_reemplazo')->nullable();
                });
            }
            if (!\Illuminate\Support\Facades\Schema::hasColumn($table, 'corrida_reemplazo')) {
                \Illuminate\Support\Facades\Schema::table($table, function (\Illuminate\Database\Schema\Blueprint $table) {
                    $table->string('corrida_reemplazo')->nullable();
                });
            }
            if (!\Illuminate\Support\Facades\Schema::hasColumn($table, 'corridas_perdidas_reemplazo')) {
                \Illuminate\Support\Facades\Schema::table($table, function (\Illuminate\Database\Schema\Blueprint $table) {
                    $table->string('corridas_perdidas_reemplazo')->nullable();
                });
            }
            if (!\Illuminate\Support\Facades\Schema::hasColumn($table, 'corrida_perdida_otro')) {
                \Illuminate\Support\Facades\Schema::table($table, function (\Illuminate\Database\Schema\Blueprint $table) {
                    $table->string('corrida_perdida_otro')->nullable();
                });
            }
        }

        return response()->json(['message' => 'PLATAFORMA setup completed successfully']);
    } catch (\Exception $e) {
        return response()->json(['error' => $e->getMessage()], 500);
    }
});

Route::get('/setup-infraccion', function () {
    try {
        \Illuminate\Support\Facades\DB::table('roles')->updateOrInsert(
            ['codigo' => 'INFRACCION'],
            ['nombre' => 'INFRACCION']
        );
        return response()->json(['message' => 'INFRACCION setup completed successfully']);
    } catch (\Exception $e) {
        return response()->json(['error' => $e->getMessage()], 500);
    }
});

Route::get('/setup-bitacora', function () {
    try {
        if (!\Illuminate\Support\Facades\Schema::hasTable('bitacoras')) {
            \Illuminate\Support\Facades\Schema::create('bitacoras', function (Illuminate\Database\Schema\Blueprint $table) {
                $table->id();
                $table->string('corrida')->nullable();
                $table->string('ruta')->nullable();
                $table->string('unidad')->nullable();
                $table->string('cambio_1')->nullable();
                $table->string('cambio_2')->nullable();
                $table->string('cambio_3')->nullable();
                $table->string('cambio_4')->nullable();
                $table->string('id_matutino')->nullable();
                $table->string('id_vespertino')->nullable();
                $table->timestamps();
            });
            return response()->json(['message' => 'BITACORA table created successfully']);
        } else {
            if (!\Illuminate\Support\Facades\Schema::hasColumn('bitacoras', 'corrida')) {
                \Illuminate\Support\Facades\Schema::table('bitacoras', function (Illuminate\Database\Schema\Blueprint $table) {
                    $table->string('corrida')->nullable()->after('id');
                    $table->string('ruta')->nullable()->after('corrida');
                    $table->string('cambio_1')->nullable()->after('unidad');
                    $table->string('cambio_2')->nullable()->after('cambio_1');
                    $table->string('cambio_3')->nullable()->after('cambio_2');
                    $table->string('cambio_4')->nullable()->after('cambio_3');
                    if (\Illuminate\Support\Facades\Schema::hasColumn('bitacoras', 'cambio')) {
                        $table->dropColumn('cambio');
                    }
                });
                return response()->json(['message' => 'BITACORA table updated with new columns successfully']);
            }
            return response()->json(['message' => 'BITACORA table already up to date']);
        }
    } catch (\Exception $e) {
        return response()->json(['error' => $e->getMessage()], 500);
    }
});