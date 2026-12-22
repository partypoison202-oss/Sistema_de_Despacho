<?php

namespace App\Http\Controllers\API;

use App\Helpers\BitacoraConductorHelper;
use App\Http\Controllers\Controller;
use App\Models\Conductor;
use Carbon\Carbon;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;

class SiniestroController extends Controller
{
    private static $tablesChecked = false;

    private const TIPOS_SINIESTRO_TITAN = [
        'ACCIDENTE',
        'CHOQUE',
        'ATROPELLADO',
    ];

    private const TIPOS_PERMITIDOS_REGISTRO = [
        'ACCIDENTE',
        'CHOQUE',
        'ATROPELLADO',
        'PERCANCE',
        'OTRO',
    ];

    private const TIPOS_VIALES = ['ACCIDENTE', 'CHOQUE', 'ATROPELLADO'];
    private const TIPOS_CRITICOS = [];

    private const ESTATUS_SEGUIMIENTO_VALIDOS = [
        'ABIERTO',
        'EN_SEGUIMIENTO',
        'EN_PROCESO_LEGAL',
        'CERRADO',
    ];

    private const RESPONSABILIDADES_VALIDAS = [
        'PENDIENTE',
        'CONDUCTOR',
        'TERCERO',
        'COMPARTIDA',
        'NO_APLICA',
    ];

    /**
     * Asegura que las tablas de siniestros existan (esquema idéntico a la migración aditiva).
     */
    private function ensureTablesExist(): void
    {
        if (self::$tablesChecked) {
            return;
        }
        self::$tablesChecked = true;

        if (Cache::has('siniestros_tables_verified_v1')) {
            return;
        }

        try {
            if (!Schema::hasTable('siniestros')) {
                Schema::create('siniestros', function (Blueprint $table) {
                    $table->id();
                    $table->string('folio', 40)->nullable()->unique();
                    $table->string('tipo_evento', 50);
                    $table->date('fecha_evento');
                    $table->string('hora_evento', 20)->nullable();
                    $table->unsignedBigInteger('unidad_id')->nullable()->index();
                    $table->string('numero_economico', 50)->nullable();
                    $table->string('tipo_unidad', 60)->nullable();
                    $table->string('ruta', 100)->nullable();
                    $table->string('corrida', 50)->nullable();
                    $table->unsignedBigInteger('conductor_id')->nullable()->index();
                    $table->string('conductor_tarjeton', 50)->nullable()->index();
                    $table->string('conductor_nombre', 200)->nullable();
                    $table->string('ubicacion', 255)->nullable();
                    $table->string('estacion_hecho', 150)->nullable();
                    $table->string('ubicacion_gps', 150)->nullable();
                    $table->text('descripcion_hechos');
                    $table->integer('lesionados_cantidad')->default(0);
                    $table->integer('fallecidos_cantidad')->default(0);
                    $table->text('nombres_afectados')->nullable();
                    $table->boolean('amerita_traslado')->nullable();
                    $table->text('diagnostico_preliminar')->nullable();
                    $table->text('danos_unidad')->nullable();
                    $table->decimal('costo_estimado', 12, 2)->nullable();
                    $table->string('tercero_nombre', 200)->nullable();
                    $table->string('tercero_vehiculo', 150)->nullable();
                    $table->string('tercero_placas', 40)->nullable();
                    $table->string('tercero_telefono', 40)->nullable();
                    $table->boolean('con_seguro')->nullable();
                    $table->string('aseguradora', 150)->nullable();
                    $table->string('numero_siniestro_aseguradora', 100)->nullable();
                    $table->string('responsabilidad', 40)->default('PENDIENTE');
                    $table->string('autoridad_interviniente', 150)->nullable();
                    $table->boolean('puesto_disposicion')->nullable();
                    $table->string('estatus_legal', 150)->nullable();
                    $table->text('asistencia_sitio')->nullable();
                    $table->string('estatus_seguimiento', 40)->default('ABIERTO');
                    $table->text('observaciones')->nullable();
                    $table->unsignedBigInteger('usuario_id')->nullable();
                    $table->string('registrado_por', 200)->nullable();
                    $table->timestamps();
                    $table->index('fecha_evento');
                    $table->index('tipo_evento');
                    $table->index('estatus_seguimiento');
                });
            }

            if (!Schema::hasTable('siniestros_fotos')) {
                Schema::create('siniestros_fotos', function (Blueprint $table) {
                    $table->id();
                    $table->foreignId('siniestro_id')->constrained('siniestros')->onDelete('cascade');
                    $table->string('ruta_foto', 255);
                    $table->timestamps();
                });
            }

            if (!Schema::hasTable('siniestros_seguimientos')) {
                Schema::create('siniestros_seguimientos', function (Blueprint $table) {
                    $table->id();
                    $table->foreignId('siniestro_id')->constrained('siniestros')->onDelete('cascade');
                    $table->date('fecha');
                    $table->string('estatus_nuevo', 40)->nullable();
                    $table->string('accion', 150);
                    $table->text('nota');
                    $table->unsignedBigInteger('usuario_id')->nullable();
                    $table->string('registrado_por', 200)->nullable();
                    $table->timestamps();
                    $table->index(['siniestro_id', 'fecha']);
                });
            }

            Cache::put('siniestros_tables_verified_v1', true, 86400);
        } catch (\Throwable $e) {
            \Log::warning('ensureTablesExist siniestros: ' . $e->getMessage());
        }
    }

    /**
     * Catálogos ligeros para el formulario de registro de siniestros:
     * unidades (con asignación actual en vivo), conductores (para vinculación automática) y rutas.
     */
    public function catalogos()
    {
        try {
            $this->ensureTablesExist();

            $unidades = [];
            if (Schema::hasTable('unidades')) {
                $opByUnidad = collect();
                if (Schema::hasTable('informacion_operativa')) {
                    $opByUnidad = DB::table('informacion_operativa')
                        ->select('unidad_id', 'ruta', 'numero_tarjeton', 'nombre_conductor', 'estatus', 'corridas')
                        ->get()
                        ->keyBy('unidad_id');
                }

                $unidades = DB::table('unidades')
                    ->select('id', 'numero_eco', 'tipo')
                    ->orderBy('numero_eco')
                    ->get()
                    ->map(function ($u) use ($opByUnidad) {
                        $op = $opByUnidad->get($u->id);
                        return [
                            'id' => $u->id,
                            'numero_eco' => $this->formatearEco($u->numero_eco),
                            'tipo' => strtoupper(trim((string) ($u->tipo ?? 'SIN CLASIFICAR'))),
                            'ruta_actual' => $op && !empty($op->ruta) ? trim((string) $op->ruta) : null,
                            'tarjeton_actual' => $op && !empty($op->numero_tarjeton) ? trim((string) $op->numero_tarjeton) : null,
                            'conductor_actual' => $op && !empty($op->nombre_conductor) ? $this->formatearNombreTitulo($op->nombre_conductor) : null,
                            'estatus_actual' => $op && !empty($op->estatus) ? trim((string) $op->estatus) : null,
                            'corrida_actual' => $op && !empty($op->corridas) ? trim((string) $op->corridas) : null,
                        ];
                    })
                    ->values()
                    ->all();
            }

            $conductores = [];
            if (Schema::hasTable('conductores')) {
                $conductores = DB::table('conductores')
                    ->select('id', 'tarjeton', 'nombres', 'apellidos', 'estatus', 'accidentes_siniestros', 'tipo_tarjeton')
                    ->orderBy('tarjeton')
                    ->get()
                    ->map(function ($c) {
                        $tarjetonLimpio = explode('_BAJA_', (string) ($c->tarjeton ?? ''))[0];
                        $nombreFull = trim(($c->apellidos ?? '') . ' ' . ($c->nombres ?? ''));
                        return [
                            'id' => $c->id,
                            'tarjeton' => $tarjetonLimpio,
                            'nombre' => $this->formatearNombreTitulo($nombreFull) ?? 'Sin nombre',
                            'estatus' => $c->estatus ?? 'activo',
                            'accidentes_siniestros' => (int) ($c->accidentes_siniestros ?? 0),
                            'tipo_tarjeton' => $c->tipo_tarjeton ?? null,
                        ];
                    })
                    ->values()
                    ->all();
            }

            $rutas = [];
            if (Schema::hasTable('rutas')) {
                $colRuta = Schema::hasColumn('rutas', 'ruta') ? 'ruta' : (Schema::hasColumn('rutas', 'nombre') ? 'nombre' : null);
                if ($colRuta) {
                    $rutas = DB::table('rutas')
                        ->select('id', $colRuta)
                        ->orderBy($colRuta)
                        ->pluck($colRuta)
                        ->filter()
                        ->values()
                        ->all();
                }
            }

            return response()->json([
                'unidades' => $unidades,
                'conductores' => $conductores,
                'rutas' => $rutas,
            ], 200);
        } catch (\Throwable $e) {
            \Log::error('Error en SiniestroController::catalogos: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al obtener catálogos de siniestros',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Endpoint principal del Dashboard Gráfico de Siniestros.
     * Consolida siniestros registrados en el módulo, reportes de Inspección de Operación (Titán)
     * y percances operativos (plataforma_movimientos / informacion_operativa / historial_operativo).
     */
    public function dashboard(Request $request)
    {
        try {
            $this->ensureTablesExist();

            $fechaDesde = $request->filled('fecha_desde') ? trim((string) $request->fecha_desde) : null;
            $fechaHasta = $request->filled('fecha_hasta') ? trim((string) $request->fecha_hasta) : null;
            $incluirDesinc = filter_var($request->input('incluir_desincorporaciones', false), FILTER_VALIDATE_BOOLEAN);

            // Mapa auxiliar tarjetón -> conductor_id para vincular percances operativos con el expediente del conductor
            $conductoresPorTarjeton = [];
            if (Schema::hasTable('conductores')) {
                $condRows = DB::table('conductores')->select('id', 'tarjeton', 'nombres', 'apellidos')->get();
                foreach ($condRows as $cr) {
                    $tBase = trim(explode('_BAJA_', (string) ($cr->tarjeton ?? ''))[0]);
                    if ($tBase === '') {
                        continue;
                    }
                    $info = [
                        'id' => $cr->id,
                        'tarjeton' => $tBase,
                        'nombre' => $this->formatearNombreTitulo(trim(($cr->apellidos ?? '') . ' ' . ($cr->nombres ?? ''))),
                    ];
                    $conductoresPorTarjeton[$tBase] = $info;
                    $conductoresPorTarjeton[ltrim($tBase, '0')] = $info;
                    $conductoresPorTarjeton[str_pad($tBase, 4, '0', STR_PAD_LEFT)] = $info;
                }
            }

            $eventos = [];

            // 0. Siniestros registrados detalladamente desde el módulo de Siniestros
            if (Schema::hasTable('siniestros')) {
                $querySin = DB::table('siniestros')
                    ->leftJoin('unidades', 'siniestros.unidad_id', '=', 'unidades.id')
                    ->leftJoin('conductores', 'siniestros.conductor_id', '=', 'conductores.id')
                    ->select(
                        'siniestros.*',
                        'unidades.numero_eco as unidad_eco_db',
                        'unidades.tipo as unidad_tipo_db',
                        'conductores.tarjeton as conductor_tarjeton_db',
                        'conductores.nombres as conductor_nombres_db',
                        'conductores.apellidos as conductor_apellidos_db',
                        'conductores.accidentes_siniestros as conductor_total_siniestros'
                    )
                    ->whereNotIn('siniestros.tipo_evento', ['CODIGO_ROJO', 'CODIGO_AMBAR', 'CODIGO_NARANJA'])
                    ->orderBy('siniestros.fecha_evento', 'desc')
                    ->orderBy('siniestros.id', 'desc');

                if ($fechaDesde) {
                    $querySin->whereDate('siniestros.fecha_evento', '>=', $fechaDesde);
                }
                if ($fechaHasta) {
                    $querySin->whereDate('siniestros.fecha_evento', '<=', $fechaHasta);
                }

                $siniestrosReg = $querySin->get();
                $sinIds = $siniestrosReg->pluck('id')->filter()->values();

                $fotosSin = collect();
                if ($sinIds->isNotEmpty() && Schema::hasTable('siniestros_fotos')) {
                    $fotosSin = DB::table('siniestros_fotos')
                        ->whereIn('siniestro_id', $sinIds)
                        ->orderBy('id')
                        ->get()
                        ->groupBy('siniestro_id');
                }

                $seguimientosSin = collect();
                if ($sinIds->isNotEmpty() && Schema::hasTable('siniestros_seguimientos')) {
                    $seguimientosSin = DB::table('siniestros_seguimientos')
                        ->whereIn('siniestro_id', $sinIds)
                        ->orderBy('fecha', 'desc')
                        ->orderBy('id', 'desc')
                        ->get()
                        ->groupBy('siniestro_id');
                }

                foreach ($siniestrosReg as $s) {
                    $eventos[] = $this->formatearSiniestroRegistrado(
                        $s,
                        $fotosSin->get($s->id, collect()),
                        $seguimientosSin->get($s->id, collect())
                    );
                }
            }

            // 1. Reportes de Inspección de Operación (reportes_titan)
            if (Schema::hasTable('reportes_titan')) {
                $tiposPermitidos = self::TIPOS_SINIESTRO_TITAN;
                if ($incluirDesinc) {
                    $tiposPermitidos[] = 'DESINCORPORACION';
                }

                $queryTitan = DB::table('reportes_titan')
                    ->leftJoin('unidades', 'reportes_titan.unidad_id', '=', 'unidades.id')
                    ->leftJoin('usuarios', 'reportes_titan.usuario_id', '=', 'usuarios.id')
                    ->select(
                        'reportes_titan.*',
                        'unidades.numero_eco as numero_economico',
                        'unidades.tipo as tipo_unidad',
                        'usuarios.nombre_completo as nombre_titan'
                    )
                    ->whereIn('reportes_titan.tipo_evento', $tiposPermitidos)
                    ->orderBy('reportes_titan.created_at', 'desc');

                if ($fechaDesde) {
                    $queryTitan->whereDate('reportes_titan.created_at', '>=', $fechaDesde);
                }
                if ($fechaHasta) {
                    $queryTitan->whereDate('reportes_titan.created_at', '<=', $fechaHasta);
                }

                $reportesTitan = $queryTitan->get();

                $reporteIds = $reportesTitan->pluck('id')->filter()->values();
                $fotosPorReporte = collect();
                if ($reporteIds->isNotEmpty() && Schema::hasTable('reportes_titan_fotos')) {
                    $fotosPorReporte = DB::table('reportes_titan_fotos')
                        ->whereIn('reporte_titan_id', $reporteIds)
                        ->get()
                        ->groupBy('reporte_titan_id');
                }

                foreach ($reportesTitan as $r) {
                    $tipo = strtoupper(trim((string) ($r->tipo_evento ?? 'ACCIDENTE')));
                    $categoria = $this->clasificarCategoria($tipo);

                    $fechaStr = $this->extraerFecha($r->created_at ?? null);
                    $horaStr = $this->normalizarHora($r->hora_evento ?? null, $r->created_at ?? null);

                    $asistenciaSitio = [];
                    if (!empty($r->asistencia_sitio)) {
                        $decoded = json_decode((string) $r->asistencia_sitio, true);
                        $asistenciaSitio = is_array($decoded) ? $decoded : [(string) $r->asistencia_sitio];
                    }

                    $fotos = isset($fotosPorReporte[$r->id])
                        ? $fotosPorReporte[$r->id]
                            ->map(fn ($f) => !empty($f->ruta_foto) ? asset('storage/' . $f->ruta_foto) : null)
                            ->filter()
                            ->values()
                            ->all()
                        : [];

                    $fallecidos = $this->parsearFallecidos($r->accidente_hubo_fallecidos ?? null, $r->accidente_fallecidos_cantidad ?? null);
                    $lesionados = isset($r->lesionados_cantidad) && is_numeric($r->lesionados_cantidad)
                        ? max(0, (int) $r->lesionados_cantidad)
                        : 0;

                    $ubicacion = trim((string) ($r->ubicacion_evento ?? ''));
                    if ($ubicacion === '' && !empty($r->ubicacion_gps)) {
                        $partesGps = explode('|', (string) $r->ubicacion_gps);
                        $ubicacion = trim($partesGps[0]);
                    }
                    if ($ubicacion === '' && !empty($r->estacion_hecho)) {
                        $ubicacion = trim((string) $r->estacion_hecho);
                    }

                    $resumenTexto = trim((string) ($r->accidente_hechos ?? $r->diagnostico_preliminar ?? $r->motivo_desincorporacion ?? $r->observaciones ?? ''));

                    $eventos[] = [
                        'id' => 'titan-' . $r->id,
                        'registro_id' => $r->id,
                        'folio' => 'TIT-' . str_pad((string) $r->id, 4, '0', STR_PAD_LEFT),
                        'origen' => 'INSPECCION',
                        'origen_label' => 'Inspección de Operación',
                        'editable' => false,
                        'tipo_evento' => $tipo,
                        'tipo_label' => $this->etiquetaTipo($tipo),
                        'categoria' => $categoria,
                        'estatus_seguimiento' => null,
                        'responsabilidad' => null,
                        'fecha' => $fechaStr,
                        'hora' => $horaStr,
                        'timestamp' => $r->created_at ? (string) $r->created_at : ($fechaStr . ' ' . ($horaStr ?: '00:00:00')),
                        'unidad_id' => $r->unidad_id ?? null,
                        'numero_economico' => $this->formatearEco($r->numero_economico ?? null),
                        'tipo_unidad' => strtoupper(trim((string) ($r->tipo_unidad ?? 'SIN CLASIFICAR'))),
                        'ruta' => trim((string) ($r->ruta_hecho ?? '')) ?: 'Sin ruta',
                        'conductor_id' => null,
                        'conductor_tarjeton' => null,
                        'conductor' => null,
                        'inspector' => $this->formatearNombreTitulo($r->nombre_titan ?? null),
                        'ubicacion' => $ubicacion !== '' ? $ubicacion : 'Sin ubicación registrada',
                        'ubicacion_gps' => $r->ubicacion_gps ?? null,
                        'lesionados' => $lesionados,
                        'fallecidos' => $fallecidos,
                        'con_seguro' => $r->accidente_seguro !== null ? (bool) $r->accidente_seguro : null,
                        'amerita_traslado' => $r->amerita_traslado !== null ? (bool) $r->amerita_traslado : null,
                        'puesto_disposicion' => $r->puesto_disposicion !== null ? (bool) $r->puesto_disposicion : null,
                        'resumen' => $resumenTexto !== '' ? $resumenTexto : 'Sin descripción registrada',
                        'fotos' => $fotos,
                        'seguimientos' => [],
                        'detalle' => [
                            'corrida' => $r->corrida ?? null,
                            'intervalo' => $r->intervalo ?? null,
                            'estacion_hecho' => $r->estacion_hecho ?? null,
                            'accidente_hecho_tipo' => $r->accidente_hecho_tipo ?? null,
                            'accidente_dueno' => $this->formatearNombreTitulo($r->accidente_dueno ?? null),
                            'accidente_vehiculo' => $r->accidente_vehiculo ?? null,
                            'accidente_placas' => $r->accidente_placas ? strtoupper(trim((string) $r->accidente_placas)) : null,
                            'accidente_edad' => $r->accidente_edad ?? null,
                            'accidente_genero' => $r->accidente_genero ?? null,
                            'accidente_favor_de_quien' => $r->accidente_favor_de_quien ?? null,
                            'accidente_cantidades_dinero' => $r->accidente_cantidades_dinero ?? null,
                            'accidente_fallecidos_nombres' => $this->formatearNombreTitulo($r->accidente_fallecidos_nombres ?? null),
                            'accidente_hora_fallecimiento' => $r->accidente_hora_fallecimiento ?? null,
                            'accidente_hora_asistencia_cemefo' => $r->accidente_hora_asistencia_cemefo ?? null,
                            'nombres_afectados' => $this->formatearNombreTitulo($r->nombres_afectados ?? null),
                            'asistencia_sitio' => $asistenciaSitio,
                            'diagnostico_preliminar' => $r->diagnostico_preliminar ?? null,
                            'estatus_legal' => $r->estatus_legal ?? null,
                            'autoridad_interviniente' => $r->autoridad_interviniente ?? null,
                            'motivo_no_disposicion' => $r->motivo_no_disposicion ?? null,
                            'motivo_desincorporacion' => $r->motivo_desincorporacion ?? null,
                            'observaciones' => $r->observaciones ?? null,
                        ],
                    ];
                }
            }

            // 2. Percances operativos (Mesa de Control + operación actual en vivo + historial operativo)
            $percancesVistos = [];

            if (Schema::hasTable('plataforma_movimientos')) {
                $queryPlat = DB::table('plataforma_movimientos')
                    ->leftJoin('unidades', 'plataforma_movimientos.unidad_id', '=', 'unidades.id')
                    ->leftJoin('usuarios', 'plataforma_movimientos.usuario_id', '=', 'usuarios.id')
                    ->select(
                        'plataforma_movimientos.*',
                        'unidades.numero_eco as numero_economico',
                        'unidades.tipo as tipo_unidad',
                        'usuarios.nombre_completo as nombre_usuario'
                    )
                    ->whereRaw('LOWER(plataforma_movimientos.estatus_nuevo) = ?', ['percance'])
                    ->orderBy('plataforma_movimientos.created_at', 'desc');

                if ($fechaDesde) {
                    $queryPlat->whereDate('plataforma_movimientos.created_at', '>=', $fechaDesde);
                }
                if ($fechaHasta) {
                    $queryPlat->whereDate('plataforma_movimientos.created_at', '<=', $fechaHasta);
                }

                foreach ($queryPlat->get() as $pm) {
                    $fechaStr = $this->extraerFecha($pm->created_at ?? null);
                    $horaStr = $this->normalizarHora(null, $pm->created_at ?? null);
                    $eco = $this->formatearEco($pm->numero_economico ?? null);
                    $dedupeKey = ($pm->unidad_id ?? $eco) . '|' . $fechaStr;
                    $percancesVistos[$dedupeKey] = true;

                    $tPlat = trim((string) ($pm->tarjeton_asignado ?? ''));
                    $condMatch = $tPlat !== '' ? ($conductoresPorTarjeton[$tPlat] ?? $conductoresPorTarjeton[ltrim($tPlat, '0')] ?? null) : null;

                    $eventos[] = [
                        'id' => 'plat-' . $pm->id,
                        'registro_id' => $pm->id,
                        'folio' => 'MC-' . str_pad((string) $pm->id, 4, '0', STR_PAD_LEFT),
                        'origen' => 'OPERACION',
                        'origen_label' => 'Mesa de Control',
                        'editable' => false,
                        'tipo_evento' => 'CHOQUE',
                        'tipo_label' => 'Percance',
                        'categoria' => 'VIAL',
                        'estatus_seguimiento' => null,
                        'responsabilidad' => null,
                        'fecha' => $fechaStr,
                        'hora' => $horaStr,
                        'timestamp' => $pm->created_at ? (string) $pm->created_at : ($fechaStr . ' 00:00:00'),
                        'unidad_id' => $pm->unidad_id ?? null,
                        'numero_economico' => $eco,
                        'tipo_unidad' => strtoupper(trim((string) ($pm->tipo_unidad ?? 'SIN CLASIFICAR'))),
                        'ruta' => trim((string) ($pm->ruta_asignada ?? '')) ?: 'Sin ruta',
                        'conductor_id' => $condMatch['id'] ?? null,
                        'conductor_tarjeton' => $condMatch['tarjeton'] ?? ($tPlat !== '' ? $tPlat : null),
                        'conductor' => $this->formatearNombreTitulo($pm->conductor_asignado ?? ($condMatch['nombre'] ?? null)),
                        'inspector' => $this->formatearNombreTitulo($pm->nombre_usuario ?? null),
                        'ubicacion' => 'Reportado en Mesa de Control',
                        'ubicacion_gps' => null,
                        'lesionados' => 0,
                        'fallecidos' => 0,
                        'con_seguro' => null,
                        'amerita_traslado' => null,
                        'puesto_disposicion' => null,
                        'resumen' => trim((string) ($pm->motivo ?? '')) ?: 'Unidad marcada con estatus de percance',
                        'fotos' => [],
                        'seguimientos' => [],
                        'detalle' => [
                            'unidad_reemplazo' => $pm->unidad_reemplazo ?? null,
                            'conductor_reemplazo' => $this->formatearNombreTitulo($pm->conductor_reemplazo ?? null),
                            'ruta_reemplazo' => $pm->ruta_reemplazo ?? null,
                            'corrida' => $pm->corrida_reemplazo ?? null,
                            'observaciones' => $pm->motivo ?? null,
                        ],
                    ];
                }
            }

            // Unidades actualmente en estatus "percance" en operación en vivo (informacion_operativa)
            if (Schema::hasTable('informacion_operativa')) {
                $queryLive = DB::table('informacion_operativa')
                    ->leftJoin('unidades', 'informacion_operativa.unidad_id', '=', 'unidades.id')
                    ->select(
                        'informacion_operativa.*',
                        'unidades.numero_eco as numero_economico',
                        'unidades.tipo as tipo_unidad'
                    )
                    ->whereRaw('LOWER(informacion_operativa.estatus) = ?', ['percance']);

                foreach ($queryLive->get() as $io) {
                    $fechaRef = $io->fecha_registro ?? ($io->updated_at ?? null);
                    $fechaStr = $this->extraerFecha($fechaRef);
                    if ($fechaDesde && $fechaStr < $fechaDesde) {
                        continue;
                    }
                    if ($fechaHasta && $fechaStr > $fechaHasta) {
                        continue;
                    }

                    $eco = $this->formatearEco($io->numero_economico ?? null);
                    $dedupeKey = ($io->unidad_id ?? $eco) . '|' . $fechaStr;
                    if (isset($percancesVistos[$dedupeKey])) {
                        continue;
                    }
                    $percancesVistos[$dedupeKey] = true;

                    $horaStr = $this->normalizarHora($io->hora_encierro ?? ($io->hora_desincorporacion ?? null), $io->updated_at ?? $fechaRef);
                    $rutaIo = trim((string) ($io->ruta ?? ($io->mantenimiento_ruta ?? '')));
                    $conductorIo = $io->nombre_conductor ?? ($io->mantenimiento_conductor ?? null);
                    $tarjetonIo = trim((string) ($io->numero_tarjeton ?? ($io->mantenimiento_tarjeton ?? '')));
                    $condMatch = $tarjetonIo !== '' ? ($conductoresPorTarjeton[$tarjetonIo] ?? $conductoresPorTarjeton[ltrim($tarjetonIo, '0')] ?? null) : null;
                    $motivoIo = trim((string) ($io->motivo_estatus ?? ($io->falla ?? ($io->observaciones ?? ''))));

                    $eventos[] = [
                        'id' => 'live-' . ($io->id ?? ($io->unidad_id ?? $eco)),
                        'registro_id' => $io->id ?? $io->unidad_id,
                        'folio' => 'OP-' . str_pad((string) ($io->unidad_id ?? $io->id ?? 0), 4, '0', STR_PAD_LEFT),
                        'origen' => 'OPERACION',
                        'origen_label' => 'Operación Actual (En Percance)',
                        'editable' => false,
                        'tipo_evento' => 'CHOQUE',
                        'tipo_label' => 'Percance',
                        'categoria' => 'VIAL',
                        'estatus_seguimiento' => null,
                        'responsabilidad' => null,
                        'activo_en_percance' => true,
                        'fecha' => $fechaStr,
                        'hora' => $horaStr,
                        'timestamp' => !empty($io->updated_at) ? (string) $io->updated_at : ($fechaStr . ' ' . ($horaStr ?: '00:00:00')),
                        'unidad_id' => $io->unidad_id ?? null,
                        'numero_economico' => $eco,
                        'tipo_unidad' => strtoupper(trim((string) ($io->tipo_unidad ?? ($io->tipo ?? 'SIN CLASIFICAR')))),
                        'ruta' => $rutaIo !== '' ? $rutaIo : 'Sin ruta',
                        'conductor_id' => $condMatch['id'] ?? null,
                        'conductor_tarjeton' => $condMatch['tarjeton'] ?? ($tarjetonIo !== '' ? $tarjetonIo : null),
                        'conductor' => $this->formatearNombreTitulo($conductorIo ?? ($condMatch['nombre'] ?? null)),
                        'inspector' => null,
                        'ubicacion' => 'Unidad actualmente en estatus Percance',
                        'ubicacion_gps' => null,
                        'lesionados' => 0,
                        'fallecidos' => 0,
                        'con_seguro' => null,
                        'amerita_traslado' => null,
                        'puesto_disposicion' => null,
                        'resumen' => $motivoIo !== '' ? $motivoIo : 'Unidad actualmente marcada en estatus de percance',
                        'fotos' => [],
                        'seguimientos' => [],
                        'detalle' => [
                            'numero_tarjeton' => $tarjetonIo !== '' ? $tarjetonIo : null,
                            'folio_mantenimiento' => $io->folio_mantenimiento ?? null,
                            'observaciones' => $io->observaciones ?? $motivoIo,
                        ],
                    ];
                }
            }

            if (Schema::hasTable('historial_operativo')) {
                $queryHist = DB::table('historial_operativo')
                    ->leftJoin('unidades', 'historial_operativo.unidad_id', '=', 'unidades.id')
                    ->select(
                        'historial_operativo.id',
                        'historial_operativo.unidad_id',
                        'historial_operativo.ruta',
                        'historial_operativo.nombre_conductor',
                        'historial_operativo.numero_tarjeton',
                        'historial_operativo.tipo',
                        'historial_operativo.motivo_estatus',
                        'historial_operativo.hora_encierro',
                        'historial_operativo.fecha_historial',
                        'historial_operativo.created_at',
                        'unidades.numero_eco as numero_economico',
                        'unidades.tipo as tipo_unidad'
                    )
                    ->whereRaw('LOWER(historial_operativo.estatus) = ?', ['percance'])
                    ->orderBy('historial_operativo.fecha_historial', 'desc')
                    ->orderBy('historial_operativo.id', 'desc');

                if ($fechaDesde) {
                    $queryHist->whereDate('historial_operativo.fecha_historial', '>=', $fechaDesde);
                }
                if ($fechaHasta) {
                    $queryHist->whereDate('historial_operativo.fecha_historial', '<=', $fechaHasta);
                }

                foreach ($queryHist->get() as $h) {
                    $fechaStr = $this->extraerFecha($h->fecha_historial ?? $h->created_at ?? null);
                    $eco = $this->formatearEco($h->numero_economico ?? null);
                    $dedupeKey = ($h->unidad_id ?? $eco) . '|' . $fechaStr;
                    if (isset($percancesVistos[$dedupeKey])) {
                        continue;
                    }
                    $percancesVistos[$dedupeKey] = true;

                    $horaStr = $this->normalizarHora($h->hora_encierro ?? null, $h->created_at ?? null);
                    $tHist = trim((string) ($h->numero_tarjeton ?? ''));
                    $condMatch = $tHist !== '' ? ($conductoresPorTarjeton[$tHist] ?? $conductoresPorTarjeton[ltrim($tHist, '0')] ?? null) : null;

                    $eventos[] = [
                        'id' => 'hist-' . $h->id,
                        'registro_id' => $h->id,
                        'folio' => 'HO-' . str_pad((string) $h->id, 4, '0', STR_PAD_LEFT),
                        'origen' => 'OPERACION',
                        'origen_label' => 'Despacho / Historial',
                        'editable' => false,
                        'tipo_evento' => 'CHOQUE',
                        'tipo_label' => 'Percance',
                        'categoria' => 'VIAL',
                        'estatus_seguimiento' => null,
                        'responsabilidad' => null,
                        'fecha' => $fechaStr,
                        'hora' => $horaStr,
                        'timestamp' => $h->created_at ? (string) $h->created_at : ($fechaStr . ' ' . ($horaStr ?: '00:00:00')),
                        'unidad_id' => $h->unidad_id ?? null,
                        'numero_economico' => $eco,
                        'tipo_unidad' => strtoupper(trim((string) ($h->tipo_unidad ?? $h->tipo ?? 'SIN CLASIFICAR'))),
                        'ruta' => trim((string) ($h->ruta ?? '')) ?: 'Sin ruta',
                        'conductor_id' => $condMatch['id'] ?? null,
                        'conductor_tarjeton' => $condMatch['tarjeton'] ?? ($tHist !== '' ? $tHist : null),
                        'conductor' => $this->formatearNombreTitulo($h->nombre_conductor ?? ($condMatch['nombre'] ?? null)),
                        'inspector' => null,
                        'ubicacion' => 'Reportado en Operación',
                        'ubicacion_gps' => null,
                        'lesionados' => 0,
                        'fallecidos' => 0,
                        'con_seguro' => null,
                        'amerita_traslado' => null,
                        'puesto_disposicion' => null,
                        'resumen' => trim((string) ($h->motivo_estatus ?? '')) ?: 'Unidad registrada con percance operativo',
                        'fotos' => [],
                        'seguimientos' => [],
                        'detalle' => [
                            'numero_tarjeton' => $tHist !== '' ? $tHist : null,
                            'observaciones' => $h->motivo_estatus ?? null,
                        ],
                    ];
                }
            }

            // Ordenar cronológicamente del más reciente al más antiguo
            usort($eventos, function ($a, $b) {
                return strcmp((string) ($b['timestamp'] ?? ''), (string) ($a['timestamp'] ?? ''));
            });

            $totalGeneral = count($eventos);
            $seriesGlobal = $this->construirSeries($eventos);

            $tipoFiltro = strtoupper(trim((string) $request->input('tipo', '')));
            if ($tipoFiltro !== '') {
                $eventos = array_values(array_filter($eventos, function ($ev) use ($tipoFiltro) {
                    return strtoupper((string) ($ev['tipo_evento'] ?? '')) === $tipoFiltro;
                }));
            }

            $resumen = $this->construirResumen($eventos);
            $series = $this->construirSeries($eventos);
            // Las tarjetas por tipo siempre muestran el desglose completo del periodo
            $series['por_tipo'] = $seriesGlobal['por_tipo'] ?? $series['por_tipo'] ?? [];
            $resumen['total_general'] = $totalGeneral;

            return response()->json([
                'eventos' => $eventos,
                'resumen' => $resumen,
                'series' => $series,
                'generado_en' => Carbon::now('America/Mexico_City')->toIso8601String(),
            ], 200);
        } catch (\Throwable $e) {
            \Log::error('Error en SiniestroController::dashboard: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al consultar el tablero de siniestros',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Registra un siniestro detallado y lo vincula automáticamente al expediente individual del conductor.
     */
    public function store(Request $request)
    {
        try {
            $this->ensureTablesExist();

            $validated = $request->validate([
                'tipo_evento' => 'required|string|in:' . implode(',', self::TIPOS_PERMITIDOS_REGISTRO),
                'fecha_evento' => 'required|date',
                'hora_evento' => 'nullable|string|max:20',
                'unidad_id' => 'nullable|integer',
                'numero_economico' => 'nullable|string|max:50',
                'tipo_unidad' => 'nullable|string|max:60',
                'ruta' => 'nullable|string|max:100',
                'corrida' => 'nullable|string|max:50',
                'conductor_id' => 'nullable|integer',
                'conductor_tarjeton' => 'nullable|string|max:50',
                'conductor_nombre' => 'nullable|string|max:200',
                'ubicacion' => 'nullable|string|max:255',
                'estacion_hecho' => 'nullable|string|max:150',
                'ubicacion_gps' => 'nullable|string|max:150',
                'descripcion_hechos' => 'required|string|min:5',
                'lesionados_cantidad' => 'nullable|integer|min:0',
                'fallecidos_cantidad' => 'nullable|integer|min:0',
                'nombres_afectados' => 'nullable|string',
                'amerita_traslado' => 'nullable',
                'diagnostico_preliminar' => 'nullable|string',
                'danos_unidad' => 'nullable|string',
                'costo_estimado' => 'nullable|numeric|min:0',
                'tercero_nombre' => 'nullable|string|max:200',
                'tercero_vehiculo' => 'nullable|string|max:150',
                'tercero_placas' => 'nullable|string|max:40',
                'tercero_telefono' => 'nullable|string|max:40',
                'con_seguro' => 'nullable',
                'aseguradora' => 'nullable|string|max:150',
                'numero_siniestro_aseguradora' => 'nullable|string|max:100',
                'responsabilidad' => 'nullable|string|in:' . implode(',', self::RESPONSABILIDADES_VALIDAS),
                'autoridad_interviniente' => 'nullable|string|max:150',
                'puesto_disposicion' => 'nullable',
                'estatus_legal' => 'nullable|string|max:150',
                'asistencia_sitio' => 'nullable',
                'estatus_seguimiento' => 'nullable|string|in:' . implode(',', self::ESTATUS_SEGUIMIENTO_VALIDOS),
                'observaciones' => 'nullable|string',
                'fotos' => 'nullable|array',
                'fotos.*' => 'nullable|image|mimes:jpeg,png,jpg,webp|max:6144',
            ]);

            DB::beginTransaction();

            $unidadData = $this->resolverUnidad(
                $validated['unidad_id'] ?? null,
                $validated['numero_economico'] ?? null,
                $validated['tipo_unidad'] ?? null
            );

            $conductorModel = $this->resolverConductor(
                $validated['conductor_id'] ?? null,
                $validated['conductor_tarjeton'] ?? null
            );

            $conductorId = $conductorModel ? $conductorModel->id : null;
            $conductorTarjeton = $conductorModel
                ? explode('_BAJA_', (string) $conductorModel->tarjeton)[0]
                : (trim((string) ($validated['conductor_tarjeton'] ?? '')) ?: null);
            $conductorNombre = $conductorModel
                ? $this->formatearNombreTitulo($conductorModel->nombre)
                : $this->formatearNombreTitulo($validated['conductor_nombre'] ?? null);

            $usuario = $request->user();
            $registradoPor = $this->formatearNombreTitulo(
                $usuario?->nombre_completo ?? $usuario?->name ?? $usuario?->usuario ?? 'Usuario'
            );

            $asistenciaJson = $this->normalizarAsistenciaSitio($request->input('asistencia_sitio'));
            $estatusSeguimiento = strtoupper((string) ($validated['estatus_seguimiento'] ?? 'ABIERTO'));
            $responsabilidad = strtoupper((string) ($validated['responsabilidad'] ?? 'PENDIENTE'));
            $tipoEvento = strtoupper(trim((string) $validated['tipo_evento']));
            $now = Carbon::now('America/Mexico_City');

            $siniestroId = DB::table('siniestros')->insertGetId([
                'folio' => null,
                'tipo_evento' => $tipoEvento,
                'fecha_evento' => $validated['fecha_evento'],
                'hora_evento' => $this->normalizarHora($validated['hora_evento'] ?? null, null),
                'unidad_id' => $unidadData['unidad_id'],
                'numero_economico' => $unidadData['numero_economico'],
                'tipo_unidad' => $unidadData['tipo_unidad'],
                'ruta' => trim((string) ($validated['ruta'] ?? '')) ?: null,
                'corrida' => trim((string) ($validated['corrida'] ?? '')) ?: null,
                'conductor_id' => $conductorId,
                'conductor_tarjeton' => $conductorTarjeton,
                'conductor_nombre' => $conductorNombre,
                'ubicacion' => !empty($validated['ubicacion']) ? trim((string) $validated['ubicacion']) : null,
                'estacion_hecho' => trim((string) ($validated['estacion_hecho'] ?? '')) ?: null,
                'ubicacion_gps' => trim((string) ($validated['ubicacion_gps'] ?? '')) ?: null,
                'descripcion_hechos' => trim((string) $validated['descripcion_hechos']),
                'lesionados_cantidad' => (int) ($validated['lesionados_cantidad'] ?? 0),
                'fallecidos_cantidad' => (int) ($validated['fallecidos_cantidad'] ?? 0),
                'nombres_afectados' => $this->formatearNombreTitulo($validated['nombres_afectados'] ?? null),
                'amerita_traslado' => $this->normalizarBool($request->input('amerita_traslado')),
                'diagnostico_preliminar' => trim((string) ($validated['diagnostico_preliminar'] ?? '')) ?: null,
                'danos_unidad' => trim((string) ($validated['danos_unidad'] ?? '')) ?: null,
                'costo_estimado' => isset($validated['costo_estimado']) && $validated['costo_estimado'] !== '' ? $validated['costo_estimado'] : null,
                'tercero_nombre' => $this->formatearNombreTitulo($validated['tercero_nombre'] ?? null),
                'tercero_vehiculo' => trim((string) ($validated['tercero_vehiculo'] ?? '')) ?: null,
                'tercero_placas' => !empty($validated['tercero_placas']) ? strtoupper(trim((string) $validated['tercero_placas'])) : null,
                'tercero_telefono' => trim((string) ($validated['tercero_telefono'] ?? '')) ?: null,
                'con_seguro' => $this->normalizarBool($request->input('con_seguro')),
                'aseguradora' => trim((string) ($validated['aseguradora'] ?? '')) ?: null,
                'numero_siniestro_aseguradora' => trim((string) ($validated['numero_siniestro_aseguradora'] ?? '')) ?: null,
                'responsabilidad' => $responsabilidad,
                'autoridad_interviniente' => trim((string) ($validated['autoridad_interviniente'] ?? '')) ?: null,
                'puesto_disposicion' => $this->normalizarBool($request->input('puesto_disposicion')),
                'estatus_legal' => trim((string) ($validated['estatus_legal'] ?? '')) ?: null,
                'asistencia_sitio' => $asistenciaJson,
                'estatus_seguimiento' => $estatusSeguimiento,
                'observaciones' => trim((string) ($validated['observaciones'] ?? '')) ?: null,
                'usuario_id' => $usuario?->id,
                'registrado_por' => $registradoPor,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            $anioFolio = substr((string) $validated['fecha_evento'], 0, 4) ?: $now->format('Y');
            $folio = 'SIN-' . $anioFolio . '-' . str_pad((string) $siniestroId, 4, '0', STR_PAD_LEFT);
            DB::table('siniestros')->where('id', $siniestroId)->update(['folio' => $folio]);

            // Guardar evidencias fotográficas
            if ($request->hasFile('fotos')) {
                foreach ($request->file('fotos') as $foto) {
                    if ($foto && $foto->isValid()) {
                        $ruta = $foto->store('siniestros/evidencias', 'public');
                        DB::table('siniestros_fotos')->insert([
                            'siniestro_id' => $siniestroId,
                            'ruta_foto' => $ruta,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]);
                    }
                }
            }

            // Registrar primer hito en el historial de seguimiento
            DB::table('siniestros_seguimientos')->insert([
                'siniestro_id' => $siniestroId,
                'fecha' => $validated['fecha_evento'],
                'estatus_nuevo' => $estatusSeguimiento,
                'accion' => 'Registro inicial del siniestro',
                'nota' => 'Expediente abierto con folio ' . $folio . '.' . ($conductorNombre ? " Vinculado automáticamente al expediente del conductor {$conductorNombre} (T-{$conductorTarjeton})." : ''),
                'usuario_id' => $usuario?->id,
                'registrado_por' => $registradoPor,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            $siniestroRow = DB::table('siniestros')->where('id', $siniestroId)->first();

            // Vinculación automática al expediente individual del conductor
            $vinculadoConductor = false;
            if ($conductorModel && $siniestroRow) {
                $this->sincronizarConExpedienteConductor($conductorModel, $siniestroRow, $registradoPor, $request, 'SINIESTRO_REGISTRADO');
                $vinculadoConductor = true;
            }

            DB::commit();

            $fotos = DB::table('siniestros_fotos')->where('siniestro_id', $siniestroId)->get();
            $seguimientos = DB::table('siniestros_seguimientos')->where('siniestro_id', $siniestroId)->orderBy('id', 'desc')->get();

            return response()->json([
                'message' => $vinculadoConductor
                    ? "Siniestro {$folio} registrado y vinculado automáticamente al expediente del conductor."
                    : "Siniestro {$folio} registrado correctamente.",
                'folio' => $folio,
                'vinculado_conductor' => $vinculadoConductor,
                'evento' => $this->formatearSiniestroRegistrado($siniestroRow, $fotos, $seguimientos),
            ], 201);
        } catch (\Illuminate\Validation\ValidationException $e) {
            return response()->json([
                'error' => 'Datos incompletos o inválidos',
                'errors' => $e->errors(),
            ], 422);
        } catch (\Throwable $e) {
            DB::rollBack();
            \Log::error('Error en SiniestroController::store: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al registrar el siniestro',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Actualiza un siniestro registrado y mantiene sincronizado el expediente del conductor.
     */
    public function update(Request $request, $id)
    {
        try {
            $this->ensureTablesExist();

            $existente = DB::table('siniestros')->where('id', $id)->first();
            if (!$existente) {
                return response()->json(['error' => 'Siniestro no encontrado'], 404);
            }

            $validated = $request->validate([
                'tipo_evento' => 'sometimes|required|string|in:' . implode(',', self::TIPOS_PERMITIDOS_REGISTRO),
                'fecha_evento' => 'sometimes|required|date',
                'hora_evento' => 'nullable|string|max:20',
                'unidad_id' => 'nullable|integer',
                'numero_economico' => 'nullable|string|max:50',
                'tipo_unidad' => 'nullable|string|max:60',
                'ruta' => 'nullable|string|max:100',
                'corrida' => 'nullable|string|max:50',
                'conductor_id' => 'nullable|integer',
                'conductor_tarjeton' => 'nullable|string|max:50',
                'conductor_nombre' => 'nullable|string|max:200',
                'ubicacion' => 'sometimes|nullable|string|max:255',
                'estacion_hecho' => 'nullable|string|max:150',
                'ubicacion_gps' => 'nullable|string|max:150',
                'descripcion_hechos' => 'sometimes|required|string|min:5',
                'lesionados_cantidad' => 'nullable|integer|min:0',
                'fallecidos_cantidad' => 'nullable|integer|min:0',
                'nombres_afectados' => 'nullable|string',
                'amerita_traslado' => 'nullable',
                'diagnostico_preliminar' => 'nullable|string',
                'danos_unidad' => 'nullable|string',
                'costo_estimado' => 'nullable|numeric|min:0',
                'tercero_nombre' => 'nullable|string|max:200',
                'tercero_vehiculo' => 'nullable|string|max:150',
                'tercero_placas' => 'nullable|string|max:40',
                'tercero_telefono' => 'nullable|string|max:40',
                'con_seguro' => 'nullable',
                'aseguradora' => 'nullable|string|max:150',
                'numero_siniestro_aseguradora' => 'nullable|string|max:100',
                'responsabilidad' => 'nullable|string|in:' . implode(',', self::RESPONSABILIDADES_VALIDAS),
                'autoridad_interviniente' => 'nullable|string|max:150',
                'puesto_disposicion' => 'nullable',
                'estatus_legal' => 'nullable|string|max:150',
                'asistencia_sitio' => 'nullable',
                'estatus_seguimiento' => 'nullable|string|in:' . implode(',', self::ESTATUS_SEGUIMIENTO_VALIDOS),
                'observaciones' => 'nullable|string',
                'fotos' => 'nullable|array',
                'fotos.*' => 'nullable|image|mimes:jpeg,png,jpg,webp|max:6144',
            ]);

            DB::beginTransaction();

            $unidadData = $this->resolverUnidad(
                $request->has('unidad_id') ? ($validated['unidad_id'] ?? null) : $existente->unidad_id,
                $request->has('numero_economico') ? ($validated['numero_economico'] ?? null) : $existente->numero_economico,
                $request->has('tipo_unidad') ? ($validated['tipo_unidad'] ?? null) : $existente->tipo_unidad
            );

            $conductorIdReq = $request->has('conductor_id') ? ($validated['conductor_id'] ?? null) : $existente->conductor_id;
            $conductorTarjReq = $request->has('conductor_tarjeton') ? ($validated['conductor_tarjeton'] ?? null) : $existente->conductor_tarjeton;
            $conductorModel = $this->resolverConductor($conductorIdReq, $conductorTarjReq);

            $nuevoConductorId = $conductorModel ? $conductorModel->id : null;
            $conductorTarjeton = $conductorModel
                ? explode('_BAJA_', (string) $conductorModel->tarjeton)[0]
                : (trim((string) ($conductorTarjReq ?? '')) ?: null);
            $conductorNombre = $conductorModel
                ? $this->formatearNombreTitulo($conductorModel->nombre)
                : $this->formatearNombreTitulo($validated['conductor_nombre'] ?? $existente->conductor_nombre);

            $usuario = $request->user();
            $usuarioNombre = $this->formatearNombreTitulo(
                $usuario?->nombre_completo ?? $usuario?->name ?? $usuario?->usuario ?? 'Usuario'
            );
            $now = Carbon::now('America/Mexico_City');

            $updateData = [
                'tipo_evento' => strtoupper(trim((string) ($validated['tipo_evento'] ?? $existente->tipo_evento))),
                'fecha_evento' => $validated['fecha_evento'] ?? $existente->fecha_evento,
                'hora_evento' => $request->has('hora_evento')
                    ? $this->normalizarHora($validated['hora_evento'] ?? null, null)
                    : $existente->hora_evento,
                'unidad_id' => $unidadData['unidad_id'],
                'numero_economico' => $unidadData['numero_economico'],
                'tipo_unidad' => $unidadData['tipo_unidad'],
                'ruta' => $request->has('ruta') ? (trim((string) ($validated['ruta'] ?? '')) ?: null) : $existente->ruta,
                'corrida' => $request->has('corrida') ? (trim((string) ($validated['corrida'] ?? '')) ?: null) : $existente->corrida,
                'conductor_id' => $nuevoConductorId,
                'conductor_tarjeton' => $conductorTarjeton,
                'conductor_nombre' => $conductorNombre,
                'ubicacion' => $request->has('ubicacion') ? (!empty($validated['ubicacion']) ? trim((string) $validated['ubicacion']) : null) : $existente->ubicacion,
                'estacion_hecho' => $request->has('estacion_hecho') ? (trim((string) ($validated['estacion_hecho'] ?? '')) ?: null) : $existente->estacion_hecho,
                'ubicacion_gps' => $request->has('ubicacion_gps') ? (trim((string) ($validated['ubicacion_gps'] ?? '')) ?: null) : $existente->ubicacion_gps,
                'descripcion_hechos' => $request->has('descripcion_hechos') ? trim((string) $validated['descripcion_hechos']) : $existente->descripcion_hechos,
                'lesionados_cantidad' => $request->has('lesionados_cantidad') ? (int) ($validated['lesionados_cantidad'] ?? 0) : $existente->lesionados_cantidad,
                'fallecidos_cantidad' => $request->has('fallecidos_cantidad') ? (int) ($validated['fallecidos_cantidad'] ?? 0) : $existente->fallecidos_cantidad,
                'nombres_afectados' => $request->has('nombres_afectados') ? $this->formatearNombreTitulo($validated['nombres_afectados'] ?? null) : $existente->nombres_afectados,
                'amerita_traslado' => $request->has('amerita_traslado') ? $this->normalizarBool($request->input('amerita_traslado')) : $existente->amerita_traslado,
                'diagnostico_preliminar' => $request->has('diagnostico_preliminar') ? (trim((string) ($validated['diagnostico_preliminar'] ?? '')) ?: null) : $existente->diagnostico_preliminar,
                'danos_unidad' => $request->has('danos_unidad') ? (trim((string) ($validated['danos_unidad'] ?? '')) ?: null) : $existente->danos_unidad,
                'costo_estimado' => $request->has('costo_estimado')
                    ? ($validated['costo_estimado'] !== '' && $validated['costo_estimado'] !== null ? $validated['costo_estimado'] : null)
                    : $existente->costo_estimado,
                'tercero_nombre' => $request->has('tercero_nombre') ? $this->formatearNombreTitulo($validated['tercero_nombre'] ?? null) : $existente->tercero_nombre,
                'tercero_vehiculo' => $request->has('tercero_vehiculo') ? (trim((string) ($validated['tercero_vehiculo'] ?? '')) ?: null) : $existente->tercero_vehiculo,
                'tercero_placas' => $request->has('tercero_placas')
                    ? (!empty($validated['tercero_placas']) ? strtoupper(trim((string) $validated['tercero_placas'])) : null)
                    : $existente->tercero_placas,
                'tercero_telefono' => $request->has('tercero_telefono') ? (trim((string) ($validated['tercero_telefono'] ?? '')) ?: null) : $existente->tercero_telefono,
                'con_seguro' => $request->has('con_seguro') ? $this->normalizarBool($request->input('con_seguro')) : $existente->con_seguro,
                'aseguradora' => $request->has('aseguradora') ? (trim((string) ($validated['aseguradora'] ?? '')) ?: null) : $existente->aseguradora,
                'numero_siniestro_aseguradora' => $request->has('numero_siniestro_aseguradora') ? (trim((string) ($validated['numero_siniestro_aseguradora'] ?? '')) ?: null) : $existente->numero_siniestro_aseguradora,
                'responsabilidad' => $request->has('responsabilidad') ? strtoupper((string) ($validated['responsabilidad'] ?? 'PENDIENTE')) : $existente->responsabilidad,
                'autoridad_interviniente' => $request->has('autoridad_interviniente') ? (trim((string) ($validated['autoridad_interviniente'] ?? '')) ?: null) : $existente->autoridad_interviniente,
                'puesto_disposicion' => $request->has('puesto_disposicion') ? $this->normalizarBool($request->input('puesto_disposicion')) : $existente->puesto_disposicion,
                'estatus_legal' => $request->has('estatus_legal') ? (trim((string) ($validated['estatus_legal'] ?? '')) ?: null) : $existente->estatus_legal,
                'asistencia_sitio' => $request->has('asistencia_sitio') ? $this->normalizarAsistenciaSitio($request->input('asistencia_sitio')) : $existente->asistencia_sitio,
                'estatus_seguimiento' => $request->has('estatus_seguimiento') ? strtoupper((string) ($validated['estatus_seguimiento'] ?? $existente->estatus_seguimiento)) : $existente->estatus_seguimiento,
                'observaciones' => $request->has('observaciones') ? (trim((string) ($validated['observaciones'] ?? '')) ?: null) : $existente->observaciones,
                'updated_at' => $now,
            ];

            DB::table('siniestros')->where('id', $id)->update($updateData);

            if ($request->hasFile('fotos')) {
                foreach ($request->file('fotos') as $foto) {
                    if ($foto && $foto->isValid()) {
                        $ruta = $foto->store('siniestros/evidencias', 'public');
                        DB::table('siniestros_fotos')->insert([
                            'siniestro_id' => $id,
                            'ruta_foto' => $ruta,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]);
                    }
                }
            }

            // Si cambió el conductor vinculado, limpiar del anterior
            if (!empty($existente->conductor_id) && (int) $existente->conductor_id !== (int) $nuevoConductorId) {
                $anterior = Conductor::find($existente->conductor_id);
                if ($anterior) {
                    $this->desvincularDeExpedienteConductor($anterior, (int) $id);
                }
            }

            $actualizado = DB::table('siniestros')->where('id', $id)->first();
            if ($conductorModel && $actualizado) {
                $this->sincronizarConExpedienteConductor($conductorModel, $actualizado, $usuarioNombre, $request, 'SINIESTRO_ACTUALIZADO');
            }

            DB::commit();

            $fotos = DB::table('siniestros_fotos')->where('siniestro_id', $id)->get();
            $seguimientos = DB::table('siniestros_seguimientos')->where('siniestro_id', $id)->orderBy('fecha', 'desc')->orderBy('id', 'desc')->get();

            return response()->json([
                'message' => 'Siniestro actualizado correctamente.',
                'evento' => $this->formatearSiniestroRegistrado($actualizado, $fotos, $seguimientos),
            ], 200);
        } catch (\Illuminate\Validation\ValidationException $e) {
            return response()->json([
                'error' => 'Datos inválidos al actualizar',
                'errors' => $e->errors(),
            ], 422);
        } catch (\Throwable $e) {
            DB::rollBack();
            \Log::error('Error en SiniestroController::update: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al actualizar el siniestro',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Agrega una nota/hito de seguimiento a un siniestro y sincroniza su estatus en el expediente del conductor.
     */
    public function agregarSeguimiento(Request $request, $id)
    {
        try {
            $this->ensureTablesExist();

            $siniestro = DB::table('siniestros')->where('id', $id)->first();
            if (!$siniestro) {
                return response()->json(['error' => 'Siniestro no encontrado'], 404);
            }

            $validated = $request->validate([
                'fecha' => 'nullable|date',
                'accion' => 'required|string|max:150',
                'nota' => 'required|string|min:3',
                'estatus_nuevo' => 'nullable|string|in:' . implode(',', self::ESTATUS_SEGUIMIENTO_VALIDOS),
            ]);

            $now = Carbon::now('America/Mexico_City');
            $fecha = $validated['fecha'] ?? $now->toDateString();
            $estatusNuevo = !empty($validated['estatus_nuevo'])
                ? strtoupper((string) $validated['estatus_nuevo'])
                : null;

            $usuario = $request->user();
            $registradoPor = $this->formatearNombreTitulo(
                $usuario?->nombre_completo ?? $usuario?->name ?? $usuario?->usuario ?? 'Usuario'
            );

            DB::beginTransaction();

            $segId = DB::table('siniestros_seguimientos')->insertGetId([
                'siniestro_id' => $id,
                'fecha' => $fecha,
                'estatus_nuevo' => $estatusNuevo,
                'accion' => trim((string) $validated['accion']),
                'nota' => trim((string) $validated['nota']),
                'usuario_id' => $usuario?->id,
                'registrado_por' => $registradoPor,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            if ($estatusNuevo) {
                DB::table('siniestros')->where('id', $id)->update([
                    'estatus_seguimiento' => $estatusNuevo,
                    'updated_at' => $now,
                ]);
            }

            $siniestroActualizado = DB::table('siniestros')->where('id', $id)->first();

            // Sincronizar automáticamente con el expediente del conductor vinculado
            if (!empty($siniestroActualizado->conductor_id)) {
                $conductorModel = Conductor::find($siniestroActualizado->conductor_id);
                if ($conductorModel) {
                    $this->sincronizarConExpedienteConductor(
                        $conductorModel,
                        $siniestroActualizado,
                        $registradoPor,
                        $request,
                        'SINIESTRO_SEGUIMIENTO',
                        trim((string) $validated['accion']) . ': ' . trim((string) $validated['nota'])
                    );
                }
            }

            DB::commit();

            $seguimientos = DB::table('siniestros_seguimientos')
                ->where('siniestro_id', $id)
                ->orderBy('fecha', 'desc')
                ->orderBy('id', 'desc')
                ->get()
                ->map(fn ($sg) => $this->formatearSeguimiento($sg))
                ->values()
                ->all();

            return response()->json([
                'message' => 'Seguimiento registrado correctamente.',
                'seguimiento_id' => $segId,
                'estatus_seguimiento' => $siniestroActualizado->estatus_seguimiento,
                'seguimientos' => $seguimientos,
            ], 201);
        } catch (\Illuminate\Validation\ValidationException $e) {
            return response()->json([
                'error' => 'Datos inválidos para el seguimiento',
                'errors' => $e->errors(),
            ], 422);
        } catch (\Throwable $e) {
            DB::rollBack();
            \Log::error('Error en SiniestroController::agregarSeguimiento: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al guardar el seguimiento',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Elimina un siniestro registrado y actualiza el expediente del conductor vinculado.
     */
    public function destroy($id)
    {
        try {
            $this->ensureTablesExist();

            $siniestro = DB::table('siniestros')->where('id', $id)->first();
            if (!$siniestro) {
                return response()->json(['error' => 'Siniestro no encontrado'], 404);
            }

            DB::beginTransaction();

            $fotos = DB::table('siniestros_fotos')->where('siniestro_id', $id)->get();
            foreach ($fotos as $f) {
                if (!empty($f->ruta_foto)) {
                    try {
                        Storage::disk('public')->delete($f->ruta_foto);
                    } catch (\Throwable $e) {
                        // Continuar aunque el archivo no exista en disco
                    }
                }
            }

            if (!empty($siniestro->conductor_id)) {
                $conductor = Conductor::find($siniestro->conductor_id);
                if ($conductor) {
                    $this->desvincularDeExpedienteConductor($conductor, (int) $id);
                }
            }

            DB::table('siniestros')->where('id', $id)->delete();

            DB::commit();

            return response()->json(['message' => 'Siniestro eliminado y desvinculado del expediente.'], 200);
        } catch (\Throwable $e) {
            DB::rollBack();
            \Log::error('Error en SiniestroController::destroy: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al eliminar el siniestro',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Devuelve los antecedentes completos de siniestros y percances de un conductor específico
     * para consulta y seguimiento tanto desde Siniestros como desde su Expediente Individual.
     */
    public function antecedentesConductor($conductorId)
    {
        try {
            $this->ensureTablesExist();

            $conductor = Conductor::find($conductorId);
            if (!$conductor) {
                return response()->json(['error' => 'Conductor no encontrado'], 404);
            }

            $tarjetonBase = trim(explode('_BAJA_', (string) ($conductor->tarjeton ?? ''))[0]);
            $tarjetonesCandidatos = array_values(array_unique(array_filter([
                $tarjetonBase,
                ltrim($tarjetonBase, '0'),
                $tarjetonBase !== '' ? str_pad($tarjetonBase, 4, '0', STR_PAD_LEFT) : null,
            ])));

            $registros = [];
            $siniestroIdsVistos = [];

            // 1. Siniestros formales en tabla `siniestros`
            if (Schema::hasTable('siniestros')) {
                $rows = DB::table('siniestros')
                    ->leftJoin('unidades', 'siniestros.unidad_id', '=', 'unidades.id')
                    ->select(
                        'siniestros.*',
                        'unidades.numero_eco as unidad_eco_db',
                        'unidades.tipo as unidad_tipo_db'
                    )
                    ->where(function ($q) use ($conductor, $tarjetonesCandidatos) {
                        $q->where('siniestros.conductor_id', $conductor->id);
                        if (!empty($tarjetonesCandidatos)) {
                            $q->orWhereIn('siniestros.conductor_tarjeton', $tarjetonesCandidatos);
                        }
                    })
                    ->whereNotIn('siniestros.tipo_evento', ['CODIGO_ROJO', 'CODIGO_AMBAR', 'CODIGO_NARANJA'])
                    ->orderBy('siniestros.fecha_evento', 'desc')
                    ->orderBy('siniestros.id', 'desc')
                    ->get();

                $sinIds = $rows->pluck('id')->values();
                $fotosMap = $sinIds->isNotEmpty() && Schema::hasTable('siniestros_fotos')
                    ? DB::table('siniestros_fotos')->whereIn('siniestro_id', $sinIds)->get()->groupBy('siniestro_id')
                    : collect();
                $segMap = $sinIds->isNotEmpty() && Schema::hasTable('siniestros_seguimientos')
                    ? DB::table('siniestros_seguimientos')->whereIn('siniestro_id', $sinIds)->orderBy('fecha', 'desc')->orderBy('id', 'desc')->get()->groupBy('siniestro_id')
                    : collect();

                foreach ($rows as $row) {
                    $siniestroIdsVistos[(int) $row->id] = true;
                    $registros[] = $this->formatearSiniestroRegistrado(
                        $row,
                        $fotosMap->get($row->id, collect()),
                        $segMap->get($row->id, collect())
                    );
                }
            }

            // 2. Registros históricos en conductores.accidentes_siniestros_detalle no duplicados
            $detalleRaw = $conductor->accidentes_siniestros_detalle;
            $detalleArr = is_array($detalleRaw) ? $detalleRaw : (is_string($detalleRaw) ? json_decode($detalleRaw, true) : []);
            if (is_array($detalleArr)) {
                foreach ($detalleArr as $idx => $item) {
                    if (!is_array($item)) {
                        continue;
                    }
                    if (!empty($item['siniestro_id']) && isset($siniestroIdsVistos[(int) $item['siniestro_id']])) {
                        continue;
                    }
                    $fechaStr = $this->extraerFecha($item['fecha'] ?? null);
                    $tipo = strtoupper(trim((string) ($item['tipo_evento'] ?? 'ACCIDENTE')));
                    $registros[] = [
                        'id' => 'kardex-' . ($item['id'] ?? $idx),
                        'registro_id' => null,
                        'folio' => $item['folio'] ?? 'KARDEX',
                        'origen' => 'KARDEX',
                        'origen_label' => $item['origen'] ?? 'Kardex del Operador',
                        'editable' => false,
                        'tipo_evento' => $tipo,
                        'tipo_label' => $item['tipo_label'] ?? $this->etiquetaTipo($tipo),
                        'categoria' => $this->clasificarCategoria($tipo),
                        'estatus_seguimiento' => $item['estatus_seguimiento'] ?? 'CERRADO',
                        'responsabilidad' => $item['responsabilidad'] ?? null,
                        'fecha' => $fechaStr,
                        'hora' => $item['hora'] ?? null,
                        'timestamp' => $fechaStr . ' 00:00:00',
                        'numero_economico' => $item['unidad'] ?? 'S/N',
                        'tipo_unidad' => 'SIN CLASIFICAR',
                        'ruta' => $item['ruta'] ?? 'Sin ruta',
                        'conductor_id' => $conductor->id,
                        'conductor_tarjeton' => $tarjetonBase,
                        'conductor' => $this->formatearNombreTitulo($conductor->nombre),
                        'ubicacion' => $item['ubicacion'] ?? 'Registrado en Kardex',
                        'lesionados' => (int) ($item['lesionados'] ?? 0),
                        'fallecidos' => (int) ($item['fallecidos'] ?? 0),
                        'resumen' => $item['motivo'] ?? ($item['descripcion'] ?? 'Antecedente registrado en expediente'),
                        'fotos' => [],
                        'seguimientos' => [],
                        'detalle' => $item,
                    ];
                }
            }

            usort($registros, fn ($a, $b) => strcmp((string) ($b['fecha'] ?? ''), (string) ($a['fecha'] ?? '')));

            $abiertos = count(array_filter($registros, fn ($r) => in_array($r['estatus_seguimiento'] ?? '', ['ABIERTO', 'EN_SEGUIMIENTO', 'EN_PROCESO_LEGAL'], true)));
            $cerrados = count(array_filter($registros, fn ($r) => ($r['estatus_seguimiento'] ?? '') === 'CERRADO'));

            return response()->json([
                'conductor' => [
                    'id' => $conductor->id,
                    'nombre' => $this->formatearNombreTitulo($conductor->nombre),
                    'tarjeton' => $tarjetonBase,
                    'estatus' => $conductor->estatus ?? 'activo',
                    'numero_licencia' => $conductor->numero_licencia ?? null,
                    'vigencia_licencia' => $conductor->vigencia_licencia ?? null,
                    'accidentes_siniestros' => max((int) ($conductor->accidentes_siniestros ?? 0), count($registros)),
                ],
                'resumen' => [
                    'total' => count($registros),
                    'abiertos' => $abiertos,
                    'cerrados' => $cerrados,
                ],
                'siniestros' => $registros,
            ], 200);
        } catch (\Throwable $e) {
            \Log::error('Error en SiniestroController::antecedentesConductor: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al consultar antecedentes del conductor',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Sincroniza un siniestro registrado con conductores.accidentes_siniestros_detalle y su contador,
     * además de asentar el movimiento en bitacora_conductores.
     */
    private function sincronizarConExpedienteConductor(
        Conductor $conductor,
        object $siniestro,
        ?string $usuarioNombre,
        Request $request,
        string $tipoAccionBitacora = 'SINIESTRO_REGISTRADO',
        ?string $notaSeguimiento = null
    ): void {
        $raw = $conductor->accidentes_siniestros_detalle;
        $detalle = is_array($raw) ? $raw : (is_string($raw) ? json_decode($raw, true) : []);
        if (!is_array($detalle)) {
            $detalle = [];
        }

        $totalSeguimientos = Schema::hasTable('siniestros_seguimientos')
            ? DB::table('siniestros_seguimientos')->where('siniestro_id', $siniestro->id)->count()
            : 0;

        $entry = [
            'id' => 'sin_' . $siniestro->id,
            'siniestro_id' => (int) $siniestro->id,
            'folio' => $siniestro->folio,
            'fecha' => substr((string) $siniestro->fecha_evento, 0, 10),
            'hora' => $siniestro->hora_evento,
            'tipo_evento' => $siniestro->tipo_evento,
            'tipo_label' => $this->etiquetaTipo((string) $siniestro->tipo_evento),
            'unidad' => $siniestro->numero_economico ?: 'S/N',
            'ruta' => $siniestro->ruta ?: 'Sin ruta',
            'ubicacion' => $siniestro->ubicacion ?: 'Sin ubicación',
            'motivo' => trim((string) $siniestro->descripcion_hechos),
            'estatus_seguimiento' => $siniestro->estatus_seguimiento ?: 'ABIERTO',
            'estado' => $this->etiquetaEstatusSeguimiento((string) ($siniestro->estatus_seguimiento ?: 'ABIERTO')),
            'responsabilidad' => $siniestro->responsabilidad ?: 'PENDIENTE',
            'lesionados' => (int) ($siniestro->lesionados_cantidad ?? 0),
            'fallecidos' => (int) ($siniestro->fallecidos_cantidad ?? 0),
            'total_seguimientos' => $totalSeguimientos,
            'ultimo_seguimiento' => $notaSeguimiento,
            'origen' => 'Módulo de Siniestros',
            'usuario' => $usuarioNombre ?: 'Sistema',
            'fecha_registro' => Carbon::now('America/Mexico_City')->toIso8601String(),
        ];

        $encontrado = false;
        foreach ($detalle as $idx => $item) {
            if (is_array($item) && (
                (isset($item['siniestro_id']) && (int) $item['siniestro_id'] === (int) $siniestro->id) ||
                (isset($item['id']) && $item['id'] === 'sin_' . $siniestro->id)
            )) {
                if ($notaSeguimiento === null && !empty($item['ultimo_seguimiento'])) {
                    $entry['ultimo_seguimiento'] = $item['ultimo_seguimiento'];
                }
                $detalle[$idx] = $entry;
                $encontrado = true;
                break;
            }
        }

        if (!$encontrado) {
            array_unshift($detalle, $entry);
        }

        $conductor->accidentes_siniestros_detalle = array_values($detalle);
        $conductor->accidentes_siniestros = count($detalle);
        $conductor->save();

        // Registrar también en la bitácora del conductor
        $resumenBitacora = $notaSeguimiento
            ? "[{$siniestro->folio}] Seguimiento ({$entry['estado']}): {$notaSeguimiento}"
            : "[{$siniestro->folio}] {$entry['tipo_label']} en Unidad {$entry['unidad']} ({$entry['ruta']}): {$entry['motivo']}";

        BitacoraConductorHelper::registrarAccion(
            $conductor,
            $tipoAccionBitacora,
            $resumenBitacora,
            $request
        );
    }

    /**
     * Remueve un siniestro de accidentes_siniestros_detalle de un conductor y recalcula su contador.
     */
    private function desvincularDeExpedienteConductor(Conductor $conductor, int $siniestroId): void
    {
        $raw = $conductor->accidentes_siniestros_detalle;
        $detalle = is_array($raw) ? $raw : (is_string($raw) ? json_decode($raw, true) : []);
        if (!is_array($detalle)) {
            return;
        }

        $filtrados = array_values(array_filter($detalle, function ($item) use ($siniestroId) {
            if (!is_array($item)) {
                return true;
            }
            if (isset($item['siniestro_id']) && (int) $item['siniestro_id'] === $siniestroId) {
                return false;
            }
            if (isset($item['id']) && $item['id'] === 'sin_' . $siniestroId) {
                return false;
            }
            return true;
        }));

        $conductor->accidentes_siniestros_detalle = $filtrados;
        $conductor->accidentes_siniestros = count($filtrados);
        $conductor->save();
    }

    private function formatearSiniestroRegistrado(object $s, $fotosCol, $seguimientosCol): array
    {
        $tipo = strtoupper(trim((string) ($s->tipo_evento ?? 'ACCIDENTE')));
        $fechaStr = $this->extraerFecha($s->fecha_evento ?? $s->created_at ?? null);
        $horaStr = $this->normalizarHora($s->hora_evento ?? null, $s->created_at ?? null);

        $asistenciaSitio = [];
        if (!empty($s->asistencia_sitio)) {
            $decoded = json_decode((string) $s->asistencia_sitio, true);
            $asistenciaSitio = is_array($decoded) ? $decoded : [(string) $s->asistencia_sitio];
        }

        $fotos = collect($fotosCol)
            ->map(fn ($f) => !empty($f->ruta_foto) ? asset('storage/' . $f->ruta_foto) : null)
            ->filter()
            ->values()
            ->all();

        $seguimientos = collect($seguimientosCol)
            ->map(fn ($sg) => $this->formatearSeguimiento($sg))
            ->values()
            ->all();

        $nombreCondDb = trim(($s->conductor_apellidos_db ?? '') . ' ' . ($s->conductor_nombres_db ?? ''));
        $conductorNombre = $this->formatearNombreTitulo($s->conductor_nombre ?: ($nombreCondDb !== '' ? $nombreCondDb : null));
        $tarjetonDb = !empty($s->conductor_tarjeton_db) ? explode('_BAJA_', (string) $s->conductor_tarjeton_db)[0] : null;
        $conductorTarjeton = $s->conductor_tarjeton ?: $tarjetonDb;

        $eco = $this->formatearEco($s->numero_economico ?: ($s->unidad_eco_db ?? null));
        $tipoUnidad = strtoupper(trim((string) ($s->tipo_unidad ?: ($s->unidad_tipo_db ?? 'SIN CLASIFICAR'))));

        return [
            'id' => 'sin-' . $s->id,
            'registro_id' => (int) $s->id,
            'folio' => $s->folio ?: ('SIN-' . str_pad((string) $s->id, 4, '0', STR_PAD_LEFT)),
            'origen' => 'SINIESTROS',
            'origen_label' => 'Registro de Siniestros',
            'editable' => true,
            'tipo_evento' => $tipo,
            'tipo_label' => $this->etiquetaTipo($tipo),
            'categoria' => $this->clasificarCategoria($tipo),
            'estatus_seguimiento' => $s->estatus_seguimiento ?: 'ABIERTO',
            'estatus_seguimiento_label' => $this->etiquetaEstatusSeguimiento((string) ($s->estatus_seguimiento ?: 'ABIERTO')),
            'responsabilidad' => $s->responsabilidad ?: 'PENDIENTE',
            'fecha' => $fechaStr,
            'hora' => $horaStr,
            'timestamp' => $fechaStr . ' ' . ($horaStr ? $horaStr . ':00' : '00:00:00'),
            'unidad_id' => $s->unidad_id ? (int) $s->unidad_id : null,
            'numero_economico' => $eco,
            'tipo_unidad' => $tipoUnidad,
            'ruta' => trim((string) ($s->ruta ?? '')) ?: 'Sin ruta',
            'conductor_id' => $s->conductor_id ? (int) $s->conductor_id : null,
            'conductor_tarjeton' => $conductorTarjeton,
            'conductor' => $conductorNombre,
            'conductor_total_siniestros' => isset($s->conductor_total_siniestros) ? (int) $s->conductor_total_siniestros : null,
            'inspector' => $this->formatearNombreTitulo($s->registrado_por ?? null),
            'ubicacion' => trim((string) ($s->ubicacion ?? '')) ?: 'Sin ubicación registrada',
            'ubicacion_gps' => $s->ubicacion_gps ?? null,
            'lesionados' => max(0, (int) ($s->lesionados_cantidad ?? 0)),
            'fallecidos' => max(0, (int) ($s->fallecidos_cantidad ?? 0)),
            'con_seguro' => $s->con_seguro !== null ? (bool) $s->con_seguro : null,
            'amerita_traslado' => $s->amerita_traslado !== null ? (bool) $s->amerita_traslado : null,
            'puesto_disposicion' => $s->puesto_disposicion !== null ? (bool) $s->puesto_disposicion : null,
            'resumen' => trim((string) ($s->descripcion_hechos ?? '')) ?: 'Sin descripción registrada',
            'fotos' => $fotos,
            'seguimientos' => $seguimientos,
            'detalle' => [
                'corrida' => $s->corrida ?? null,
                'estacion_hecho' => $s->estacion_hecho ?? null,
                'accidente_dueno' => $this->formatearNombreTitulo($s->tercero_nombre ?? null),
                'accidente_vehiculo' => $s->tercero_vehiculo ?? null,
                'accidente_placas' => $s->tercero_placas ? strtoupper(trim((string) $s->tercero_placas)) : null,
                'tercero_telefono' => $s->tercero_telefono ?? null,
                'aseguradora' => $s->aseguradora ?? null,
                'numero_siniestro_aseguradora' => $s->numero_siniestro_aseguradora ?? null,
                'danos_unidad' => $s->danos_unidad ?? null,
                'costo_estimado' => $s->costo_estimado !== null ? (float) $s->costo_estimado : null,
                'nombres_afectados' => $this->formatearNombreTitulo($s->nombres_afectados ?? null),
                'asistencia_sitio' => $asistenciaSitio,
                'diagnostico_preliminar' => $s->diagnostico_preliminar ?? null,
                'estatus_legal' => $s->estatus_legal ?? null,
                'autoridad_interviniente' => $s->autoridad_interviniente ?? null,
                'observaciones' => $s->observaciones ?? null,
            ],
        ];
    }

    private function formatearSeguimiento(object $sg): array
    {
        return [
            'id' => (int) $sg->id,
            'fecha' => $this->extraerFecha($sg->fecha ?? $sg->created_at ?? null),
            'estatus_nuevo' => $sg->estatus_nuevo ?? null,
            'estatus_nuevo_label' => !empty($sg->estatus_nuevo) ? $this->etiquetaEstatusSeguimiento((string) $sg->estatus_nuevo) : null,
            'accion' => $sg->accion ?? 'Seguimiento',
            'nota' => $sg->nota ?? '',
            'registrado_por' => $this->formatearNombreTitulo($sg->registrado_por ?? null) ?: 'Sistema',
            'created_at' => !empty($sg->created_at) ? (string) $sg->created_at : null,
        ];
    }

    private function resolverUnidad($unidadId, $numeroEco, $tipoUnidad): array
    {
        $uRow = null;
        if (!empty($unidadId) && Schema::hasTable('unidades')) {
            $uRow = DB::table('unidades')->where('id', $unidadId)->first();
        } elseif (!empty($numeroEco) && Schema::hasTable('unidades')) {
            $ecoClean = trim((string) $numeroEco);
            $uRow = DB::table('unidades')
                ->whereRaw('LOWER(numero_eco) = ?', [strtolower($ecoClean)])
                ->first();
        }

        if ($uRow) {
            return [
                'unidad_id' => (int) $uRow->id,
                'numero_economico' => $this->formatearEco($uRow->numero_eco),
                'tipo_unidad' => strtoupper(trim((string) ($uRow->tipo ?: ($tipoUnidad ?: 'SIN CLASIFICAR')))),
            ];
        }

        return [
            'unidad_id' => $unidadId ? (int) $unidadId : null,
            'numero_economico' => !empty($numeroEco) ? $this->formatearEco($numeroEco) : 'S/N',
            'tipo_unidad' => strtoupper(trim((string) ($tipoUnidad ?: 'SIN CLASIFICAR'))),
        ];
    }

    private function resolverConductor($conductorId, $tarjeton): ?Conductor
    {
        if (!Schema::hasTable('conductores')) {
            return null;
        }
        if (!empty($conductorId)) {
            $c = Conductor::find($conductorId);
            if ($c) {
                return $c;
            }
        }
        $tClean = trim((string) ($tarjeton ?? ''));
        if ($tClean !== '') {
            $candidatos = array_values(array_unique(array_filter([
                $tClean,
                ltrim($tClean, '0'),
                str_pad($tClean, 4, '0', STR_PAD_LEFT),
            ])));
            return Conductor::whereIn('tarjeton', $candidatos)->first();
        }
        return null;
    }

    private function normalizarBool($val): ?bool
    {
        if ($val === null || $val === '' || $val === 'null' || $val === 'undefined') {
            return null;
        }
        if (is_bool($val)) {
            return $val;
        }
        if ($val === 'true' || $val === '1' || $val === 1 || $val === 'si' || $val === 'SI') {
            return true;
        }
        if ($val === 'false' || $val === '0' || $val === 0 || $val === 'no' || $val === 'NO') {
            return false;
        }
        return null;
    }

    private function normalizarAsistenciaSitio($input): ?string
    {
        if ($input === null || $input === '') {
            return null;
        }
        if (is_array($input)) {
            $clean = array_values(array_filter(array_map('trim', $input)));
            return empty($clean) ? null : json_encode($clean, JSON_UNESCAPED_UNICODE);
        }
        if (is_string($input)) {
            $decoded = json_decode($input, true);
            if (is_array($decoded)) {
                $clean = array_values(array_filter(array_map('trim', $decoded)));
                return empty($clean) ? null : json_encode($clean, JSON_UNESCAPED_UNICODE);
            }
            $parts = array_values(array_filter(array_map('trim', explode(',', $input))));
            return empty($parts) ? null : json_encode($parts, JSON_UNESCAPED_UNICODE);
        }
        return null;
    }

    private function clasificarCategoria(string $tipo): string
    {
        if (in_array($tipo, self::TIPOS_CRITICOS, true)) {
            return 'CODIGO_CRITICO';
        }
        if (in_array($tipo, self::TIPOS_VIALES, true)) {
            return 'VIAL';
        }
        return 'VIAL';
    }

    private function etiquetaTipo(string $tipo): string
    {
        $map = [
            'ACCIDENTE' => 'Accidente',
            'CHOQUE' => 'Percance',
            'ATROPELLADO' => 'Atropellado',
            'PERCANCE' => 'Percance',
            'DESINCORPORACION' => 'Desincorporación',
            'OTRO' => 'Otro Siniestro',
        ];
        return $map[$tipo] ?? ucfirst(strtolower(str_replace('_', ' ', $tipo)));
    }

    private function etiquetaEstatusSeguimiento(string $estatus): string
    {
        $map = [
            'ABIERTO' => 'Abierto',
            'EN_SEGUIMIENTO' => 'En seguimiento',
            'EN_PROCESO_LEGAL' => 'En proceso legal',
            'CERRADO' => 'Cerrado',
        ];
        return $map[strtoupper($estatus)] ?? ucfirst(strtolower(str_replace('_', ' ', $estatus)));
    }

    private function formatearEco($eco): string
    {
        $str = trim((string) ($eco ?? ''));
        if ($str === '') {
            return 'S/N';
        }
        return str_starts_with(strtoupper($str), 'ECO') ? strtoupper($str) : $str;
    }

    private function formatearNombreTitulo($nombre): ?string
    {
        $str = trim((string) ($nombre ?? ''));
        if ($str === '') {
            return null;
        }
        return mb_convert_case(mb_strtolower($str, 'UTF-8'), MB_CASE_TITLE, 'UTF-8');
    }

    private function extraerFecha($valor): string
    {
        if (empty($valor)) {
            return Carbon::now('America/Mexico_City')->toDateString();
        }
        try {
            return Carbon::parse($valor)->toDateString();
        } catch (\Throwable $e) {
            return substr((string) $valor, 0, 10);
        }
    }

    private function normalizarHora($horaExplicita, $createdAt): ?string
    {
        $raw = trim((string) ($horaExplicita ?? ''));
        if ($raw !== '' && preg_match('/(\d{1,2}):(\d{2})/', $raw, $m)) {
            return str_pad($m[1], 2, '0', STR_PAD_LEFT) . ':' . $m[2];
        }
        if (!empty($createdAt)) {
            try {
                return Carbon::parse($createdAt)->format('H:i');
            } catch (\Throwable $e) {
                return null;
            }
        }
        return null;
    }

    private function parsearFallecidos($hubo, $cantidad): int
    {
        if (is_numeric($cantidad) && (int) $cantidad > 0) {
            return (int) $cantidad;
        }
        $h = strtoupper(trim((string) ($hubo ?? '')));
        if (in_array($h, ['SI', 'SÍ', 'TRUE', '1', 'YES'], true)) {
            return 1;
        }
        return 0;
    }

    private function construirResumen(array $eventos): array
    {
        $viales = 0;
        $criticos = 0;
        $percances = 0;
        $lesionados = 0;
        $fallecidos = 0;
        $traslados = 0;
        $conSeguro = 0;
        $evaluadosSeguro = 0;
        $unidadesUnicas = [];
        $rutasUnicas = [];
        $conductoresUnicos = [];
        $enSeguimiento = 0;

        foreach ($eventos as $ev) {
            if ($ev['categoria'] === 'VIAL') {
                $viales++;
            } elseif ($ev['categoria'] === 'CODIGO_CRITICO') {
                $criticos++;
            } else {
                $percances++;
            }

            $lesionados += (int) ($ev['lesionados'] ?? 0);
            $fallecidos += (int) ($ev['fallecidos'] ?? 0);
            if ($ev['amerita_traslado'] === true) {
                $traslados++;
            }

            if ($ev['con_seguro'] !== null) {
                $evaluadosSeguro++;
                if ($ev['con_seguro'] === true) {
                    $conSeguro++;
                }
            }

            if (in_array($ev['estatus_seguimiento'] ?? '', ['ABIERTO', 'EN_SEGUIMIENTO', 'EN_PROCESO_LEGAL'], true)) {
                $enSeguimiento++;
            }

            if (!empty($ev['numero_economico']) && $ev['numero_economico'] !== 'S/N') {
                $unidadesUnicas[$ev['numero_economico']] = true;
            }
            if (!empty($ev['ruta']) && $ev['ruta'] !== 'Sin ruta') {
                $rutasUnicas[$ev['ruta']] = true;
            }
            if (!empty($ev['conductor'])) {
                $conductoresUnicos[$ev['conductor']] = true;
            }
        }

        return [
            'total' => count($eventos),
            'siniestros_viales' => $viales,
            'codigos_criticos' => $criticos,
            'percances_operativos' => $percances,
            'total_lesionados' => $lesionados,
            'total_fallecidos' => $fallecidos,
            'total_traslados' => $traslados,
            'con_seguro' => $conSeguro,
            'evaluados_seguro' => $evaluadosSeguro,
            'unidades_afectadas' => count($unidadesUnicas),
            'rutas_afectadas' => count($rutasUnicas),
            'conductores_vinculados' => count($conductoresUnicos),
            'en_seguimiento' => $enSeguimiento,
        ];
    }

    private function construirSeries(array $eventos): array
    {
        $porTipo = [];
        $porFecha = [];
        $porFlota = [];
        $porUnidad = [];
        $porRuta = [];
        $porConductor = [];
        $franjas = [
            '05:00 - 08:59' => 0,
            '09:00 - 12:59' => 0,
            '13:00 - 16:59' => 0,
            '17:00 - 20:59' => 0,
            '21:00 - 00:59' => 0,
            '01:00 - 04:59' => 0,
        ];

        foreach ($eventos as $ev) {
            // Por tipo
            $tKey = $ev['tipo_evento'];
            if (!isset($porTipo[$tKey])) {
                $porTipo[$tKey] = [
                    'tipo' => $tKey,
                    'nombre' => $ev['tipo_label'],
                    'categoria' => $ev['categoria'],
                    'cantidad' => 0,
                ];
            }
            $porTipo[$tKey]['cantidad']++;

            // Por fecha (tendencia)
            $fKey = $ev['fecha'];
            if (!isset($porFecha[$fKey])) {
                $porFecha[$fKey] = [
                    'fecha' => $fKey,
                    'total' => 0,
                    'viales' => 0,
                    'criticos' => 0,
                    'percances' => 0,
                ];
            }
            $porFecha[$fKey]['total']++;
            if ($ev['categoria'] === 'VIAL') {
                $porFecha[$fKey]['viales']++;
            } elseif ($ev['categoria'] === 'CODIGO_CRITICO') {
                $porFecha[$fKey]['criticos']++;
            } else {
                $porFecha[$fKey]['percances']++;
            }

            // Por flota
            $flota = $ev['tipo_unidad'] ?: 'SIN CLASIFICAR';
            $porFlota[$flota] = ($porFlota[$flota] ?? 0) + 1;

            // Por unidad
            if (!empty($ev['numero_economico']) && $ev['numero_economico'] !== 'S/N') {
                $uKey = $ev['numero_economico'];
                if (!isset($porUnidad[$uKey])) {
                    $porUnidad[$uKey] = ['unidad' => $uKey, 'flota' => $flota, 'cantidad' => 0];
                }
                $porUnidad[$uKey]['cantidad']++;
            }

            // Por ruta
            if (!empty($ev['ruta']) && $ev['ruta'] !== 'Sin ruta') {
                $rKey = $ev['ruta'];
                $porRuta[$rKey] = ($porRuta[$rKey] ?? 0) + 1;
            }

            // Por conductor
            if (!empty($ev['conductor'])) {
                $cKey = !empty($ev['conductor_id']) ? ('id:' . $ev['conductor_id']) : ('nom:' . $ev['conductor']);
                if (!isset($porConductor[$cKey])) {
                    $porConductor[$cKey] = [
                        'conductor_id' => $ev['conductor_id'] ?? null,
                        'nombre' => $ev['conductor'],
                        'tarjeton' => $ev['conductor_tarjeton'] ?? null,
                        'cantidad' => 0,
                    ];
                }
                $porConductor[$cKey]['cantidad']++;
            }

            // Por franja horaria
            if (!empty($ev['hora']) && preg_match('/^(\d{2}):/', $ev['hora'], $hm)) {
                $h = (int) $hm[1];
                if ($h >= 5 && $h < 9) {
                    $franjas['05:00 - 08:59']++;
                } elseif ($h >= 9 && $h < 13) {
                    $franjas['09:00 - 12:59']++;
                } elseif ($h >= 13 && $h < 17) {
                    $franjas['13:00 - 16:59']++;
                } elseif ($h >= 17 && $h < 21) {
                    $franjas['17:00 - 20:59']++;
                } elseif ($h >= 21 || $h < 1) {
                    $franjas['21:00 - 00:59']++;
                } else {
                    $franjas['01:00 - 04:59']++;
                }
            }
        }

        ksort($porFecha);
        usort($porTipo, fn ($a, $b) => $b['cantidad'] <=> $a['cantidad']);
        arsort($porFlota);
        usort($porUnidad, fn ($a, $b) => $b['cantidad'] <=> $a['cantidad']);
        arsort($porRuta);
        usort($porConductor, fn ($a, $b) => $b['cantidad'] <=> $a['cantidad']);

        $flotaList = [];
        foreach ($porFlota as $k => $v) {
            $flotaList[] = ['nombre' => $k, 'cantidad' => $v];
        }

        $rutaList = [];
        foreach (array_slice($porRuta, 0, 8, true) as $k => $v) {
            $rutaList[] = ['ruta' => $k, 'cantidad' => $v];
        }

        $franjaList = [];
        foreach ($franjas as $k => $v) {
            $franjaList[] = ['franja' => $k, 'cantidad' => $v];
        }

        return [
            'por_tipo' => array_values($porTipo),
            'tendencia' => array_values($porFecha),
            'por_flota' => $flotaList,
            'por_franja_horaria' => $franjaList,
            'top_unidades' => array_slice(array_values($porUnidad), 0, 8),
            'top_rutas' => $rutaList,
            'top_conductores' => array_slice(array_values($porConductor), 0, 8),
        ];
    }
}
