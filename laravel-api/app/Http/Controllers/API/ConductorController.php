<?php

namespace App\Http\Controllers\API;

use App\Http\Controllers\Controller;
use App\Models\Conductor;
use App\Helpers\BitacoraConductorHelper;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Database\Schema\Blueprint;
use Carbon\Carbon;
use Carbon\CarbonPeriod;
use Illuminate\Support\Str;

class ConductorController extends Controller
{
    private static $columnsChecked = false;

    private function ensureColumnsExist()
    {
        if (self::$columnsChecked) return;
        self::$columnsChecked = true;

        if (\Illuminate\Support\Facades\Cache::has('conductores_cols_verified_v3')) {
            return;
        }

        try {
            if (Schema::hasTable('conductores')) {
                if (!Schema::hasColumn('conductores', 'estatus')) {
                    Schema::table('conductores', function (Blueprint $table) {
                        $table->string('estatus', 20)->default('activo');
                    });
                }
                if (!Schema::hasColumn('conductores', 'tipo_tarjeton')) {
                    Schema::table('conductores', function (Blueprint $table) {
                        $table->string('tipo_tarjeton', 50)->nullable();
                    });
                }
                if (!Schema::hasColumn('conductores', 'expedicion_tarjeton')) {
                    Schema::table('conductores', function (Blueprint $table) {
                        $table->date('expedicion_tarjeton')->nullable();
                    });
                }
                if (!Schema::hasColumn('conductores', 'vencimiento_tarjeton')) {
                    Schema::table('conductores', function (Blueprint $table) {
                        $table->date('vencimiento_tarjeton')->nullable();
                    });
                }
                if (!Schema::hasColumn('conductores', 'numero_licencia')) {
                    Schema::table('conductores', function (Blueprint $table) {
                        $table->string('numero_licencia', 50)->nullable();
                    });
                }
                if (!Schema::hasColumn('conductores', 'vigencia_licencia')) {
                    Schema::table('conductores', function (Blueprint $table) {
                        $table->date('vigencia_licencia')->nullable();
                    });
                }
                if (!Schema::hasColumn('conductores', 'foto')) {
                    Schema::table('conductores', function (Blueprint $table) {
                        $table->string('foto', 255)->nullable();
                    });
                }
                if (!Schema::hasColumn('conductores', 'faltas_detalle')) {
                    Schema::table('conductores', function (Blueprint $table) {
                        $table->text('faltas_detalle')->nullable();
                    });
                }
                if (!Schema::hasColumn('conductores', 'descansos_detalle')) {
                    Schema::table('conductores', function (Blueprint $table) {
                        $table->text('descansos_detalle')->nullable();
                    });
                }
                if (!Schema::hasColumn('conductores', 'vacaciones_detalle')) {
                    Schema::table('conductores', function (Blueprint $table) {
                        $table->text('vacaciones_detalle')->nullable();
                    });
                }
                if (!Schema::hasColumn('conductores', 'incapacidades_detalle')) {
                    Schema::table('conductores', function (Blueprint $table) {
                        $table->text('incapacidades_detalle')->nullable();
                    });
                }
                if (!Schema::hasColumn('conductores', 'asistencias_detalle')) {
                    Schema::table('conductores', function (Blueprint $table) {
                        $table->json('asistencias_detalle')->nullable();
                    });
                }
                if (!Schema::hasColumn('conductores', 'fecha_reingreso')) {
                    Schema::table('conductores', function (Blueprint $table) {
                        $table->date('fecha_reingreso')->nullable()->after('fecha_ingreso');
                    });
                }
                if (!Schema::hasColumn('conductores', 'fecha_contrato')) {
                    Schema::table('conductores', function (Blueprint $table) {
                        $table->date('fecha_contrato')->nullable();
                    });
                }
                if (!Schema::hasColumn('conductores', 'numero_empleado')) {
                    Schema::table('conductores', function (Blueprint $table) {
                        $table->string('numero_empleado', 50)->nullable();
                    });
                }
                if (!Schema::hasColumn('conductores', 'validacion_rh_daf')) {
                    Schema::table('conductores', function (Blueprint $table) {
                        $table->boolean('validacion_rh_daf')->default(false);
                    });
                }
                if (!Schema::hasColumn('conductores', 'capacitaciones_detalle')) {
                    Schema::table('conductores', function (Blueprint $table) {
                        $table->json('capacitaciones_detalle')->nullable();
                    });
                }
            }
            \Illuminate\Support\Facades\Cache::put('conductores_cols_verified_v3', true, 86400);
        } catch (\Throwable $e) {
            // Manejo silencioso si las columnas ya existen o si el driver de DB rechaza DDL durante GET
        }
    }

    /**
     * Determina si un conductor está asignado actualmente en información operativa (como titular o relevo).
     */
    private function verificarConductorAsignadoOperativa($tarjeton): bool
    {
        $tarjetonClean = trim((string)($tarjeton ?? ''));
        if ($tarjetonClean === '') {
            return false;
        }

        $tarjetonPad = str_pad($tarjetonClean, 4, '0', STR_PAD_LEFT);
        $tarjetonSinCeros = ltrim($tarjetonClean, '0');
        $tarjetonesBusqueda = array_values(array_unique(array_filter([$tarjetonClean, $tarjetonPad, $tarjetonSinCeros])));

        if (!Schema::hasTable('informacion_operativa')) {
            return false;
        }

        try {
            return DB::table('informacion_operativa')
                ->where(function ($q) use ($tarjetonesBusqueda) {
                    $q->whereIn('numero_tarjeton', $tarjetonesBusqueda)
                      ->orWhereIn('relevo_tarjeton', $tarjetonesBusqueda);
                })
                ->exists();
        } catch (\Throwable $e) {
            return false;
        }
    }

    /**
     * Limpia de forma segura faltas erróneas registradas con fecha futura y sincroniza
     * la columna numérica 'faltas' con los registros reales pendientes de 'faltas_detalle'.
     */
    public static function limpiarFaltasFuturasErroneas()
    {
        $hoyMexico = \Carbon\Carbon::today('America/Mexico_City')->toDateString();
        $corregidos = 0;

        try {
            // 1. Conductores con detalle de faltas: limpiar fechas futuras y recalcular
            $conductoresConDetalle = Conductor::whereNotNull('faltas_detalle')->get();
            foreach ($conductoresConDetalle as $c) {
                $raw = $c->faltas_detalle;
                $items = is_string($raw) ? json_decode($raw, true) : (is_array($raw) ? $raw : []);
                if (!is_array($items)) continue;

                $cambiado = false;
                $itemsFiltrados = [];
                foreach ($items as $f) {
                    if (!is_array($f)) continue;
                    $fechaStr = substr((string)($f['fecha'] ?? ''), 0, 10);
                    if ($fechaStr && $fechaStr > $hoyMexico) {
                        $cambiado = true; // Falta futura detectada y descartada
                    } else {
                        $itemsFiltrados[] = $f;
                    }
                }

                $pendientesCount = 0;
                foreach ($itemsFiltrados as $f) {
                    $esJust = (!empty($f['justificada'])) || (isset($f['estado']) && $f['estado'] === 'justificada');
                    if (!$esJust && (!isset($f['estado']) || $f['estado'] !== 'retardo')) {
                        $pendientesCount++;
                    }
                }

                if ($cambiado || (int)$c->faltas !== $pendientesCount) {
                    $c->faltas_detalle = array_values($itemsFiltrados);
                    $c->faltas = $pendientesCount;
                    if ($c->faltas === 0 && $c->estado_servicio === 'falta') {
                        $c->estado_servicio = 'disponible';
                    }
                    $eval = $c->evaluarInhabilitacionFaltas();
                    if ($c->estatus === 'inhabilitado' && empty($eval['inhabilitado'])) {
                        $c->estatus = 'activo';
                    }
                    $c->save();
                    $corregidos++;
                }
            }

            // 2. Conductores donde faltas_detalle es NULL o vacío pero faltas > 0 (ej. Operador 0383)
            $conductoresDesfasados = Conductor::where(function ($q) {
                $q->whereNull('faltas_detalle')
                  ->orWhere('faltas_detalle', '')
                  ->orWhere('faltas_detalle', '[]')
                  ->orWhere('faltas_detalle', 'null');
            })->where('faltas', '>', 0)->get();

            foreach ($conductoresDesfasados as $c) {
                $c->faltas = 0;
                if ($c->estado_servicio === 'falta') {
                    $c->estado_servicio = 'disponible';
                }
                if ($c->estatus === 'inhabilitado') {
                    $c->estatus = 'activo';
                }
                $c->save();
                $corregidos++;
            }
        } catch (\Throwable $e) {
            \Log::error('Error en limpiarFaltasFuturasErroneas: ' . $e->getMessage());
        }

        return $corregidos;
    }

    /**
     * Endpoint API para limpiar faltas erróneas con fecha futura y sincronizar contadores.
     */
    public function limpiarFaltasFuturasRoute(Request $request)
    {
        $corregidos = self::limpiarFaltasFuturasErroneas();
        return response()->json([
            'status' => 'success',
            'message' => "Proceso completado. Se sincronizaron y corrigieron {$corregidos} conductores.",
            'conductores_corregidos' => $corregidos
        ]);
    }

    public function index(Request $request)
    {
        @ini_set('memory_limit', '512M');
        try {
            $this->ensureColumnsExist();

            // Auto-sincronizar faltas desfasadas de manera transparente
            try {
                self::limpiarFaltasFuturasErroneas();
            } catch (\Throwable $e) {
                // Silencioso
            }

            $query = Conductor::query();

            // Filtrar sólo operadores activos (no dados de baja ni inhabilitados) por defecto
            if (!$request->has('incluir_bajas') || $request->incluir_bajas !== 'true') {
                $query->where(function ($q) {
                    $q->where('estatus', 'activo')
                      ->orWhereNull('estatus');
                });
            }

            // Excluir blobs pesados (foto y qr_documento en base64) por defecto para aligerar la respuesta (de 67MB a ~150KB)
            if (!$request->boolean('con_fotos')) {
                $columns = [
                    'id', 'tarjeton', 'nombres', 'apellidos', 'tipo_tarjeton', 'expedicion_tarjeton', 'vencimiento_tarjeton',
                    'estado_servicio', 'estatus',
                    'ultima_capacitacion', 'proxima_capacitacion', 'accidentes_siniestros', 'faltas', 'retardos',
                    'amonestaciones', 'reconocimientos', 'condicionamientos_juridicos', 'condicionamientos_medicos',
                    'permutas', 'permisos', 'evaluacion', 'observaciones', 'numero_licencia', 'vigencia_licencia', 'sexo',
                    'fecha_nacimiento', 'telefono', 'referencia_1', 'referencia_2', 'fecha_ingreso', 'fecha_reingreso',
                    'fecha_contrato', 'numero_empleado', 'validacion_rh_daf',
                    'amonestaciones_detalle', 'reconocimientos_detalle', 'permisos_detalle', 'permutas_detalle',
                    'accidentes_siniestros_detalle', 'faltas_detalle', 'retardos_detalle', 'descansos_detalle',
                    'vacaciones_detalle', 'incapacidades_detalle', 'capacitaciones_detalle', 'created_at', 'updated_at',
                    DB::raw("CASE WHEN foto IS NOT NULL AND LENGTH(foto) > 0 THEN true ELSE false END as tiene_foto"),
                    DB::raw("CASE WHEN qr_documento IS NOT NULL AND LENGTH(qr_documento) > 0 THEN true ELSE false END as tiene_qr")
                ];
                $query->select($columns);
            }

            // Obtener todos los tarjetones asignados en tiempo real en despacho con lookup O(1)
            $asignacionesMap = [];
            try {
                $titulares = DB::table('informacion_operativa')
                    ->whereNotNull('numero_tarjeton')
                    ->where('numero_tarjeton', '!=', '')
                    ->pluck('numero_tarjeton');
                foreach ($titulares as $t) {
                    $strT = trim((string)$t);
                    $asignacionesMap[$strT] = true;
                    $asignacionesMap[ltrim($strT, '0')] = true;
                    $asignacionesMap[str_pad($strT, 4, '0', STR_PAD_LEFT)] = true;
                }

                $relevos = DB::table('informacion_operativa')
                    ->whereNotNull('relevo_tarjeton')
                    ->where('relevo_tarjeton', '!=', '')
                    ->pluck('relevo_tarjeton');
                foreach ($relevos as $r) {
                    $strR = trim((string)$r);
                    $asignacionesMap[$strR] = true;
                    $asignacionesMap[ltrim($strR, '0')] = true;
                    $asignacionesMap[str_pad($strR, 4, '0', STR_PAD_LEFT)] = true;
                }
            } catch (\Throwable $e) {
                $asignacionesMap = [];
            }

            $conFotos = $request->boolean('con_fotos');
            $conductores = $query->get()->map(function ($c) use ($asignacionesMap, $conFotos) {
                if (!$conFotos) {
                    $c->foto = null;
                    $c->qr_documento = null;
                }
                $tarjetonClean = trim((string)($c->tarjeton ?? ''));
                $estaAsignado = isset($asignacionesMap[$tarjetonClean]);

                try {
                    // Evaluar regla de 4 faltas en 30 días
                    $eval = $c->evaluarInhabilitacionFaltas();
                    if (!empty($eval['inhabilitado']) && $c->estatus !== 'inhabilitado') {
                        $c->estatus = 'inhabilitado';
                        $c->estado_servicio = null;
                        try {
                            DB::table('conductores')->where('id', $c->id)->update([
                                'estatus' => 'inhabilitado',
                                'estado_servicio' => null
                            ]);
                            DB::table('informacion_operativa')
                                ->where('numero_tarjeton', $c->tarjeton)
                                ->update([
                                    'numero_tarjeton' => null,
                                    'nombre_conductor' => null
                                ]);
                        } catch (\Throwable $e) {
                            // Ignorar errores de actualización en lectura
                        }
                    } elseif ($c->estatus === 'inhabilitado' && empty($eval['inhabilitado'])) {
                        // El operador ya no acumula 4 faltas en la ventana: reactivar a activo
                        $c->estatus = 'activo';
                        $c->estado_servicio = $estaAsignado ? 'en_servicio' : 'disponible';
                        try {
                            DB::table('conductores')->where('id', $c->id)->update([
                                'estatus' => 'activo',
                                'estado_servicio' => $c->estado_servicio
                            ]);
                        } catch (\Throwable $e) {
                            // Ignorar errores de actualización en lectura
                        }
                    }
                } catch (\Throwable $e) {
                    // Ignorar error individual por registro
                }

                if ($c->estatus === 'baja' || $c->estatus === 'inhabilitado') {
                    $c->estado_servicio = null;
                } elseif ($c->estado_servicio !== 'maniobrista' && !in_array($c->estado_servicio, ['falta', 'incapacidad', 'permiso', 'descanso'])) {
                    $c->estado_servicio = $estaAsignado ? 'en_servicio' : ($c->estado_servicio ?? 'disponible');
                }
                return $c;
            });

            // Si no se incluyeron bajas/inhabilitados explícitamente, filtrar aquellos que hayan resultado inhabilitados al evaluar
            if (!$request->has('incluir_bajas') || $request->incluir_bajas !== 'true') {
                $conductores = $conductores->filter(function ($c) {
                    return $c->estatus === 'activo' || is_null($c->estatus);
                })->values();
            }

            return response()->json($conductores);
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::error('Error al listar conductores: ' . $e->getMessage());
            return response()->json(['error' => 'Error al listar conductores', 'message' => $e->getMessage()], 500);
        }
    }

    public function show($id)
    {
        $this->ensureColumnsExist();
        $conductor = Conductor::findOrFail($id);

        try {
            $this->limpiarDuplicadosConductor($conductor);
            $conductor = $conductor->fresh();

            $eval = $conductor->evaluarInhabilitacionFaltas();
            if (!empty($eval['inhabilitado']) && $conductor->estatus !== 'inhabilitado') {
                $conductor->estatus = 'inhabilitado';
                $conductor->estado_servicio = null;
                try {
                    DB::table('conductores')->where('id', $conductor->id)->update([
                        'estatus' => 'inhabilitado',
                        'estado_servicio' => null
                    ]);
                    DB::table('informacion_operativa')
                        ->where('numero_tarjeton', $conductor->tarjeton)
                        ->update([
                            'numero_tarjeton' => null,
                            'nombre_conductor' => null
                        ]);
                } catch (\Throwable $e) {
                    \Illuminate\Support\Facades\Log::warning('Error actualizando conductor inhabilitado: ' . $e->getMessage());
                }
            } elseif ($conductor->estatus === 'inhabilitado' && empty($eval['inhabilitado'])) {
                $conductor->estatus = 'activo';
                $estaAsignado = $this->verificarConductorAsignadoOperativa($conductor->tarjeton);
                $conductor->estado_servicio = $estaAsignado ? 'en_servicio' : 'disponible';
                try {
                    DB::table('conductores')->where('id', $conductor->id)->update([
                        'estatus' => 'activo',
                        'estado_servicio' => $conductor->estado_servicio
                    ]);
                } catch (\Throwable $e) {
                    // Manejo silencioso en lectura
                }
            }
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::warning('Error evaluando faltas en show conductor: ' . $e->getMessage());
        }

        $estaAsignado = $this->verificarConductorAsignadoOperativa($conductor->tarjeton);

        if ($conductor->estatus === 'baja' || $conductor->estatus === 'inhabilitado') {
            $conductor->estado_servicio = null;
        } elseif ($conductor->estado_servicio !== 'maniobrista' && !in_array($conductor->estado_servicio, ['falta', 'incapacidad', 'permiso', 'descanso'])) {
            $conductor->estado_servicio = $estaAsignado ? 'en_servicio' : ($conductor->estado_servicio ?? 'disponible');
        }

        $conductor->tiene_foto = !empty($conductor->foto);
        $conductor->tiene_qr = !empty($conductor->qr_documento);

        // Adjuntar siniestros vinculados directamente desde el módulo de Siniestros (con fotos y seguimientos)
        try {
            if (Schema::hasTable('siniestros')) {
                $tarjetonBase = trim(explode('_BAJA_', (string) ($conductor->tarjeton ?? ''))[0]);
                $candidatosTarj = array_values(array_unique(array_filter([
                    $tarjetonBase,
                    ltrim($tarjetonBase, '0'),
                    $tarjetonBase !== '' ? str_pad($tarjetonBase, 4, '0', STR_PAD_LEFT) : null,
                ])));

                $sinRows = DB::table('siniestros')
                    ->leftJoin('unidades', 'siniestros.unidad_id', '=', 'unidades.id')
                    ->select(
                        'siniestros.*',
                        'unidades.numero_eco as unidad_eco_db',
                        'unidades.tipo as unidad_tipo_db'
                    )
                    ->where(function ($q) use ($conductor, $candidatosTarj) {
                        $q->where('siniestros.conductor_id', $conductor->id);
                        if (!empty($candidatosTarj)) {
                            $q->orWhereIn('siniestros.conductor_tarjeton', $candidatosTarj);
                        }
                    })
                    ->whereNotIn('siniestros.tipo_evento', ['CODIGO_ROJO', 'CODIGO_AMBAR', 'CODIGO_NARANJA'])
                    ->orderBy('siniestros.fecha_evento', 'desc')
                    ->orderBy('siniestros.id', 'desc')
                    ->get();

                $sinIds = $sinRows->pluck('id')->values();
                $fotosMap = $sinIds->isNotEmpty() && Schema::hasTable('siniestros_fotos')
                    ? DB::table('siniestros_fotos')->whereIn('siniestro_id', $sinIds)->get()->groupBy('siniestro_id')
                    : collect();
                $segMap = $sinIds->isNotEmpty() && Schema::hasTable('siniestros_seguimientos')
                    ? DB::table('siniestros_seguimientos')->whereIn('siniestro_id', $sinIds)->orderBy('fecha', 'desc')->orderBy('id', 'desc')->get()->groupBy('siniestro_id')
                    : collect();

                $vinculados = $sinRows->map(function ($s) use ($fotosMap, $segMap) {
                    $fotos = $fotosMap->get($s->id, collect())
                        ->map(fn ($f) => !empty($f->ruta_foto) ? asset('storage/' . $f->ruta_foto) : null)
                        ->filter()->values()->all();
                    $seguimientos = $segMap->get($s->id, collect())
                        ->map(fn ($sg) => [
                            'id' => (int) $sg->id,
                            'fecha' => substr((string) ($sg->fecha ?? $sg->created_at ?? ''), 0, 10),
                            'estatus_nuevo' => $sg->estatus_nuevo ?? null,
                            'accion' => $sg->accion ?? 'Seguimiento',
                            'nota' => $sg->nota ?? '',
                            'registrado_por' => $sg->registrado_por ?? 'Sistema',
                            'created_at' => $sg->created_at ?? null,
                        ])->values()->all();

                    return [
                        'id' => (int) $s->id,
                        'folio' => $s->folio,
                        'tipo_evento' => $s->tipo_evento,
                        'fecha' => substr((string) $s->fecha_evento, 0, 10),
                        'hora' => $s->hora_evento,
                        'unidad' => $s->numero_economico ?: ($s->unidad_eco_db ?: 'S/N'),
                        'tipo_unidad' => $s->tipo_unidad ?: ($s->unidad_tipo_db ?: 'SIN CLASIFICAR'),
                        'ruta' => $s->ruta ?: 'Sin ruta',
                        'ubicacion' => $s->ubicacion ?: 'Sin ubicación',
                        'descripcion_hechos' => $s->descripcion_hechos,
                        'lesionados_cantidad' => (int) ($s->lesionados_cantidad ?? 0),
                        'fallecidos_cantidad' => (int) ($s->fallecidos_cantidad ?? 0),
                        'danos_unidad' => $s->danos_unidad,
                        'costo_estimado' => $s->costo_estimado !== null ? (float) $s->costo_estimado : null,
                        'tercero_nombre' => $s->tercero_nombre,
                        'tercero_vehiculo' => $s->tercero_vehiculo,
                        'tercero_placas' => $s->tercero_placas,
                        'con_seguro' => $s->con_seguro !== null ? (bool) $s->con_seguro : null,
                        'aseguradora' => $s->aseguradora,
                        'numero_siniestro_aseguradora' => $s->numero_siniestro_aseguradora,
                        'responsabilidad' => $s->responsabilidad ?: 'PENDIENTE',
                        'autoridad_interviniente' => $s->autoridad_interviniente,
                        'estatus_legal' => $s->estatus_legal,
                        'estatus_seguimiento' => $s->estatus_seguimiento ?: 'ABIERTO',
                        'observaciones' => $s->observaciones,
                        'registrado_por' => $s->registrado_por,
                        'fotos' => $fotos,
                        'seguimientos' => $seguimientos,
                    ];
                })->values()->all();

                // Incluir percances operativos vinculados por tarjetón (Mesa de Control, Operación Actual e Historial)
                $percancesVistos = [];
                if (!empty($candidatosTarj)) {
                    try {
                        if (Schema::hasTable('plataforma_movimientos')) {
                            $platPercances = DB::table('plataforma_movimientos')
                                ->leftJoin('unidades', 'plataforma_movimientos.unidad_id', '=', 'unidades.id')
                                ->select(
                                    'plataforma_movimientos.id',
                                    'plataforma_movimientos.created_at',
                                    'plataforma_movimientos.ruta_asignada',
                                    'plataforma_movimientos.motivo',
                                    'unidades.numero_eco',
                                    'unidades.tipo as tipo_unidad'
                                )
                                ->whereIn('plataforma_movimientos.tarjeton_asignado', $candidatosTarj)
                                ->whereRaw('LOWER(plataforma_movimientos.estatus_nuevo) = ?', ['percance'])
                                ->orderBy('plataforma_movimientos.created_at', 'desc')
                                ->get();

                            foreach ($platPercances as $pm) {
                                $fechaStr = substr((string) ($pm->created_at ?? ''), 0, 10);
                                $eco = $pm->numero_eco ?: 'S/N';
                                $dedupe = $eco . '|' . $fechaStr;
                                if (isset($percancesVistos[$dedupe])) continue;
                                $percancesVistos[$dedupe] = true;

                                $vinculados[] = [
                                    'id' => 'plat-' . $pm->id,
                                    'folio' => 'MC-' . str_pad((string) $pm->id, 4, '0', STR_PAD_LEFT),
                                    'tipo_evento' => 'CHOQUE',
                                    'fecha' => $fechaStr,
                                    'hora' => substr((string) ($pm->created_at ?? ''), 11, 5) ?: null,
                                    'unidad' => $eco,
                                    'tipo_unidad' => $pm->tipo_unidad ?: 'SIN CLASIFICAR',
                                    'ruta' => $pm->ruta_asignada ?: 'Sin ruta',
                                    'ubicacion' => null,
                                    'descripcion_hechos' => trim((string) ($pm->motivo ?? '')) ?: 'Percance operativo',
                                    'responsabilidad' => 'PENDIENTE',
                                    'estatus_seguimiento' => 'ABIERTO',
                                    'observaciones' => $pm->motivo ?? null,
                                    'fotos' => [],
                                    'seguimientos' => [],
                                ];
                            }
                        }
                    } catch (\Throwable $e) {
                        \Log::warning('ConductorController::show plataforma_movimientos percances: ' . $e->getMessage());
                    }

                    try {
                        if (Schema::hasTable('informacion_operativa')) {
                            $ioPercances = DB::table('informacion_operativa')
                                ->leftJoin('unidades', 'informacion_operativa.unidad_id', '=', 'unidades.id')
                                ->select(
                                    'informacion_operativa.id',
                                    'informacion_operativa.updated_at',
                                    'informacion_operativa.fecha_registro',
                                    'informacion_operativa.ruta',
                                    'informacion_operativa.motivo_estatus',
                                    'informacion_operativa.observaciones',
                                    'unidades.numero_eco',
                                    'unidades.tipo as tipo_unidad'
                                )
                                ->whereIn('informacion_operativa.numero_tarjeton', $candidatosTarj)
                                ->whereRaw('LOWER(informacion_operativa.estatus) = ?', ['percance'])
                                ->get();

                            foreach ($ioPercances as $io) {
                                $fechaStr = substr((string) ($io->fecha_registro ?? $io->updated_at ?? ''), 0, 10);
                                $eco = $io->numero_eco ?: 'S/N';
                                $dedupe = $eco . '|' . $fechaStr;
                                if (isset($percancesVistos[$dedupe])) continue;
                                $percancesVistos[$dedupe] = true;

                                $motivo = trim((string) ($io->motivo_estatus ?? $io->observaciones ?? ''));
                                $vinculados[] = [
                                    'id' => 'io-' . $io->id,
                                    'folio' => 'OP-' . str_pad((string) $io->id, 4, '0', STR_PAD_LEFT),
                                    'tipo_evento' => 'CHOQUE',
                                    'fecha' => $fechaStr,
                                    'hora' => substr((string) ($io->updated_at ?? ''), 11, 5) ?: null,
                                    'unidad' => $eco,
                                    'tipo_unidad' => $io->tipo_unidad ?: 'SIN CLASIFICAR',
                                    'ruta' => $io->ruta ?: 'Sin ruta',
                                    'ubicacion' => null,
                                    'descripcion_hechos' => $motivo !== '' ? $motivo : 'Percance operativo',
                                    'responsabilidad' => 'PENDIENTE',
                                    'estatus_seguimiento' => 'ABIERTO',
                                    'observaciones' => $motivo !== '' ? $motivo : null,
                                    'fotos' => [],
                                    'seguimientos' => [],
                                ];
                            }
                        }
                    } catch (\Throwable $e) {
                        \Log::warning('ConductorController::show informacion_operativa percances: ' . $e->getMessage());
                    }

                    try {
                        if (Schema::hasTable('historial_operativo')) {
                            $histPercances = DB::table('historial_operativo')
                                ->leftJoin('unidades', 'historial_operativo.unidad_id', '=', 'unidades.id')
                                ->select(
                                    'historial_operativo.id',
                                    'historial_operativo.fecha_historial',
                                    'historial_operativo.created_at',
                                    'historial_operativo.ruta',
                                    'historial_operativo.motivo_estatus',
                                    'unidades.numero_eco',
                                    'unidades.tipo as tipo_unidad'
                                )
                                ->whereIn('historial_operativo.numero_tarjeton', $candidatosTarj)
                                ->whereRaw('LOWER(historial_operativo.estatus) = ?', ['percance'])
                                ->orderBy('historial_operativo.fecha_historial', 'desc')
                                ->orderBy('historial_operativo.id', 'desc')
                                ->get();

                            foreach ($histPercances as $h) {
                                $fechaStr = substr((string) ($h->fecha_historial ?? $h->created_at ?? ''), 0, 10);
                                $eco = $h->numero_eco ?: 'S/N';
                                $dedupe = $eco . '|' . $fechaStr;
                                if (isset($percancesVistos[$dedupe])) continue;
                                $percancesVistos[$dedupe] = true;

                                $motivo = trim((string) ($h->motivo_estatus ?? ''));
                                $vinculados[] = [
                                    'id' => 'hist-' . $h->id,
                                    'folio' => 'HO-' . str_pad((string) $h->id, 4, '0', STR_PAD_LEFT),
                                    'tipo_evento' => 'CHOQUE',
                                    'fecha' => $fechaStr,
                                    'hora' => substr((string) ($h->created_at ?? ''), 11, 5) ?: null,
                                    'unidad' => $eco,
                                    'tipo_unidad' => $h->tipo_unidad ?: 'SIN CLASIFICAR',
                                    'ruta' => $h->ruta ?: 'Sin ruta',
                                    'ubicacion' => null,
                                    'descripcion_hechos' => $motivo !== '' ? $motivo : 'Percance operativo',
                                    'responsabilidad' => 'PENDIENTE',
                                    'estatus_seguimiento' => 'CERRADO',
                                    'observaciones' => $motivo !== '' ? $motivo : null,
                                    'fotos' => [],
                                    'seguimientos' => [],
                                ];
                            }
                        }
                    } catch (\Throwable $e) {
                        \Log::warning('ConductorController::show historial_operativo percances: ' . $e->getMessage());
                    }
                }

                usort($vinculados, fn ($a, $b) => strcmp((string) ($b['fecha'] ?? ''), (string) ($a['fecha'] ?? '')));
                $conductor->siniestros_vinculados = $vinculados;
            } else {
                $conductor->siniestros_vinculados = [];
            }
        } catch (\Throwable $e) {
            $conductor->siniestros_vinculados = [];
        }

        // Adjuntar información del módulo de Atención Médica (estatus, restricciones, monitoreo y próxima cita)
        try {
            if (Schema::hasTable('atencion_medica_pacientes')) {
                $pacienteMed = DB::table('atencion_medica_pacientes')
                    ->where('conductor_id', $conductor->id)
                    ->first();

                if ($pacienteMed) {
                    $estatusCtrl = strtoupper(trim((string) ($pacienteMed->estatus_control ?? 'EN_CONTROL')));
                    $hoyMed = \Carbon\Carbon::now('America/Mexico_City')->toDateString();

                    $proximaCita = null;
                    $citasMed = [];
                    if (Schema::hasTable('atencion_medica_citas')) {
                        $proximaRow = DB::table('atencion_medica_citas')
                            ->where('paciente_id', $pacienteMed->id)
                            ->where('fecha_cita', '>=', $hoyMed)
                            ->where('estatus_cita', 'PROGRAMADA')
                            ->orderBy('fecha_cita', 'asc')
                            ->orderBy('hora_cita', 'asc')
                            ->first();

                        if ($proximaRow) {
                            $proximaCita = [
                                'id' => (int) $proximaRow->id,
                                'fecha_cita' => (string) $proximaRow->fecha_cita,
                                'hora_cita' => $proximaRow->hora_cita ? (string) $proximaRow->hora_cita : '',
                                'motivo' => trim((string) ($proximaRow->motivo ?? '')),
                            ];
                        }

                        $citasMed = DB::table('atencion_medica_citas')
                            ->where('paciente_id', $pacienteMed->id)
                            ->orderBy('fecha_cita', 'desc')
                            ->orderBy('id', 'desc')
                            ->limit(10)
                            ->get()
                            ->map(fn ($c) => [
                                'id' => (int) $c->id,
                                'fecha_cita' => (string) $c->fecha_cita,
                                'hora_cita' => $c->hora_cita ? (string) $c->hora_cita : '',
                                'motivo' => trim((string) ($c->motivo ?? '')),
                                'estatus_cita' => (string) ($c->estatus_cita ?? 'PROGRAMADA'),
                            ])->values()->all();
                    }

                    $seguimientosMed = [];
                    if (Schema::hasTable('atencion_medica_seguimientos')) {
                        $seguimientosMed = DB::table('atencion_medica_seguimientos')
                            ->where('paciente_id', $pacienteMed->id)
                            ->orderBy('fecha_registro', 'desc')
                            ->orderBy('id', 'desc')
                            ->limit(10)
                            ->get()
                            ->map(fn ($sg) => [
                                'id' => (int) $sg->id,
                                'fecha_registro' => (string) $sg->fecha_registro,
                                'estatus_control' => strtoupper(trim((string) ($sg->estatus_control ?? 'EN_CONTROL'))),
                                'nota_evolucion' => (string) $sg->nota_evolucion,
                                'registrado_por' => $sg->registrado_por ?? null,
                            ])->values()->all();
                    }

                    $conductor->atencion_medica = [
                        'paciente_id' => (int) $pacienteMed->id,
                        'estatus_control' => $estatusCtrl,
                        'estatus_control_label' => $estatusCtrl === 'SIN_CONTROL' ? 'Sin control' : 'En control',
                        'restricciones_medicas' => trim((string) ($pacienteMed->restricciones_medicas ?? '')),
                        'proxima_cita' => $proximaCita,
                        'ultimo_seguimiento' => $seguimientosMed[0] ?? null,
                        'seguimientos' => $seguimientosMed,
                        'citas' => $citasMed,
                    ];
                } else {
                    $conductor->atencion_medica = null;
                }
            } else {
                $conductor->atencion_medica = null;
            }
        } catch (\Throwable $e) {
            $conductor->atencion_medica = null;
        }

        // Calcular horas laboradas en solo lectura cruzando historial_operativo e informacion_operativa
        $conductor->horas_trabajadas_resumen = $this->calcularHorasTrabajadasConductor($conductor->tarjeton);

        return response()->json($conductor);
    }

    /**
     * Convierte una cadena de hora (24h o 12h AM/PM) a minutos transcurridos desde medianoche.
     * Retorna null si la cadena está vacía o no tiene un formato de hora válido.
     */
    private function parsearHoraAMinutos($horaRaw): ?int
    {
        if (empty($horaRaw)) {
            return null;
        }

        $str = trim((string) $horaRaw);
        $upper = strtoupper($str);
        $esPM = str_contains($upper, 'P.M') || str_contains($upper, 'PM');
        $esAM = str_contains($upper, 'A.M') || str_contains($upper, 'AM');

        // Normalizar separadores (ej. "09 58 09 A.M." -> "09:58:09")
        $limpia = preg_replace('/[^0-9: ]/', '', $str);
        $limpia = trim((string) preg_replace('/\s+/', ':', trim((string) $limpia)), ':');

        if (!preg_match('/^(\d{1,2}):(\d{2})(?::(\d{2}))?/', $limpia, $m)) {
            return null;
        }

        $horas = (int) $m[1];
        $minutos = (int) $m[2];

        if ($esPM && $horas < 12) {
            $horas += 12;
        } elseif ($esAM && $horas === 12) {
            $horas = 0;
        }

        if ($horas < 0 || $horas > 23 || $minutos < 0 || $minutos > 59) {
            return null;
        }

        return ($horas * 60) + $minutos;
    }

    /**
     * Normaliza un número de tarjetón quitando sufijos de baja y ceros a la izquierda para comparación.
     */
    private function normalizarTarjetonParaHoras($tarjeton): string
    {
        $base = trim(explode('_BAJA_', (string) ($tarjeton ?? ''))[0]);
        if ($base === '') {
            return '';
        }
        return ctype_digit($base) ? (ltrim($base, '0') ?: '0') : strtoupper($base);
    }

    /**
     * Calcula las horas laboradas reales del conductor en modo SOLO LECTURA (sin alterar BD).
     * Regla operativa:
     *  - Titular (numero_tarjeton): inicia en hora_real_salida_patio y termina en relevo_hora (si hubo relevo)
     *    o en hora_desincorporacion / hora_encierro si no hubo relevo.
     *  - Relevo (relevo_tarjeton): inicia en relevo_hora y termina en hora_desincorporacion / hora_encierro.
     * Solo se contabilizan jornadas cerradas que tengan hora de inicio y hora de fin válidas.
     */
    private function calcularHorasTrabajadasConductor($tarjeton): array
    {
        $metaMensualProgramada = 240;
        $resumenVacio = [
            'trabajadas_dia' => 0,
            'trabajadas_quincena' => 0,
            'trabajadas_mes' => 0,
            'programadas_mes' => $metaMensualProgramada,
            'porcentaje_mes' => 0,
            'ultima_jornada_horas' => 0,
            'ultima_jornada_fecha' => null,
            'semanal_horas' => 0,
            'promedio_dia_en_dia' => 0,
            'promedio_dia_quincena' => 0,
            'promedio_dia_horas' => 0,
            'dias_operados_dia' => 0,
            'dias_operados_quincena' => 0,
            'dias_operados_mes' => 0,
            'total_historico_horas' => 0,
            'jornadas_cerradas_total' => 0,
            'jornadas_recientes' => [],
        ];

        $tarjetonNorm = $this->normalizarTarjetonParaHoras($tarjeton);
        if ($tarjetonNorm === '') {
            return $resumenVacio;
        }

        $tarjetonBase = trim(explode('_BAJA_', (string) ($tarjeton ?? ''))[0]);
        $candidatos = array_values(array_unique(array_filter([
            $tarjetonBase,
            ltrim($tarjetonBase, '0'),
            ctype_digit($tarjetonBase) ? str_pad($tarjetonBase, 4, '0', STR_PAD_LEFT) : null,
        ])));

        if (empty($candidatos)) {
            return $resumenVacio;
        }

        try {
            $hoy = Carbon::today('America/Mexico_City');
            $hoyFechaStr = $hoy->toDateString();
            $inicioMes = $hoy->copy()->startOfMonth()->toDateString();
            // Quincena en curso: 1 al 15 o 16 al fin de mes
            $inicioQuincena = $hoy->day <= 15
                ? $hoy->copy()->startOfMonth()->toDateString()
                : $hoy->copy()->day(16)->toDateString();
            $finQuincena = $hoy->day <= 15
                ? $hoy->copy()->day(15)->toDateString()
                : $hoy->copy()->endOfMonth()->toDateString();
            $inicioSemana = $hoy->copy()->startOfWeek(Carbon::MONDAY)->toDateString();
            $finSemana = $hoy->copy()->endOfWeek(Carbon::SUNDAY)->toDateString();

            $agrupadoDiaUnidad = [];

            // 1. Consultar historial_operativo únicamente para las fechas/unidades donde participó el conductor
            if (Schema::hasTable('historial_operativo')) {
                $participaciones = DB::table('historial_operativo')
                    ->select('fecha_historial', 'unidad_id')
                    ->where(function ($q) use ($candidatos) {
                        $q->whereIn('numero_tarjeton', $candidatos)
                          ->orWhereIn('relevo_tarjeton', $candidatos);
                    })
                    ->distinct()
                    ->get();

                if ($participaciones->isNotEmpty()) {
                    $fechas = $participaciones->pluck('fecha_historial')->unique()->values()->all();
                    $unidades = $participaciones->pluck('unidad_id')->unique()->values()->all();
                    $paresValidos = [];
                    foreach ($participaciones as $p) {
                        $paresValidos[$p->fecha_historial . '_' . $p->unidad_id] = true;
                    }

                    $registrosHist = DB::table('historial_operativo')
                        ->leftJoin('unidades', 'historial_operativo.unidad_id', '=', 'unidades.id')
                        ->select(
                            'historial_operativo.fecha_historial',
                            'historial_operativo.unidad_id',
                            'historial_operativo.momento',
                            'historial_operativo.numero_tarjeton',
                            'historial_operativo.hora_real_salida_patio',
                            'historial_operativo.relevo_tarjeton',
                            'historial_operativo.relevo_hora',
                            'historial_operativo.hora_desincorporacion',
                            'historial_operativo.hora_encierro',
                            'unidades.numero_eco as unidad_eco'
                        )
                        ->whereIn('historial_operativo.fecha_historial', $fechas)
                        ->whereIn('historial_operativo.unidad_id', $unidades)
                        ->orderBy('historial_operativo.id', 'asc')
                        ->get();

                    foreach ($registrosHist as $r) {
                        $clave = $r->fecha_historial . '_' . $r->unidad_id;
                        if (!isset($paresValidos[$clave])) {
                            continue;
                        }
                        if (!isset($agrupadoDiaUnidad[$clave])) {
                            $agrupadoDiaUnidad[$clave] = [
                                'fecha' => substr((string) $r->fecha_historial, 0, 10),
                                'unidad' => $r->unidad_eco ?: ('U-' . $r->unidad_id),
                                'titular' => null,
                                'hora_real_salida' => null,
                                'relevo' => null,
                                'relevo_hora' => null,
                                'hora_cierre' => null,
                            ];
                        }

                        if (!empty($r->numero_tarjeton)) {
                            $agrupadoDiaUnidad[$clave]['titular'] = $r->numero_tarjeton;
                        }
                        if (!empty($r->hora_real_salida_patio)) {
                            $agrupadoDiaUnidad[$clave]['hora_real_salida'] = $r->hora_real_salida_patio;
                        }
                        if (!empty($r->relevo_tarjeton)) {
                            $agrupadoDiaUnidad[$clave]['relevo'] = $r->relevo_tarjeton;
                        }
                        if (!empty($r->relevo_hora)) {
                            $agrupadoDiaUnidad[$clave]['relevo_hora'] = $r->relevo_hora;
                        }
                        if (!empty($r->hora_desincorporacion)) {
                            $agrupadoDiaUnidad[$clave]['hora_cierre'] = $r->hora_desincorporacion;
                        }
                        if (!empty($r->hora_encierro)) {
                            $agrupadoDiaUnidad[$clave]['hora_cierre'] = $r->hora_encierro;
                        }
                    }
                }
            }

            // 2. Complementar con la operación viva del día actual en informacion_operativa (si aplica)
            if (Schema::hasTable('informacion_operativa')) {
                $hoyStr = $hoy->toDateString();
                $registrosHoy = DB::table('informacion_operativa')
                    ->leftJoin('unidades', 'informacion_operativa.unidad_id', '=', 'unidades.id')
                    ->select(
                        'informacion_operativa.unidad_id',
                        'informacion_operativa.numero_tarjeton',
                        'informacion_operativa.hora_real_salida_patio',
                        'informacion_operativa.relevo_tarjeton',
                        'informacion_operativa.relevo_hora',
                        'informacion_operativa.hora_desincorporacion',
                        'informacion_operativa.hora_encierro',
                        'unidades.numero_eco as unidad_eco'
                    )
                    ->where(function ($q) use ($candidatos) {
                        $q->whereIn('informacion_operativa.numero_tarjeton', $candidatos)
                          ->orWhereIn('informacion_operativa.relevo_tarjeton', $candidatos);
                    })
                    ->get();

                foreach ($registrosHoy as $r) {
                    $clave = $hoyStr . '_' . $r->unidad_id;
                    if (!isset($agrupadoDiaUnidad[$clave])) {
                        $agrupadoDiaUnidad[$clave] = [
                            'fecha' => $hoyStr,
                            'unidad' => $r->unidad_eco ?: ('U-' . $r->unidad_id),
                            'titular' => $r->numero_tarjeton ?: null,
                            'hora_real_salida' => $r->hora_real_salida_patio ?: null,
                            'relevo' => $r->relevo_tarjeton ?: null,
                            'relevo_hora' => $r->relevo_hora ?: null,
                            'hora_cierre' => $r->hora_encierro ?: ($r->hora_desincorporacion ?: null),
                        ];
                    } else {
                        if (empty($agrupadoDiaUnidad[$clave]['hora_real_salida']) && !empty($r->hora_real_salida_patio)) {
                            $agrupadoDiaUnidad[$clave]['hora_real_salida'] = $r->hora_real_salida_patio;
                        }
                        if (empty($agrupadoDiaUnidad[$clave]['relevo']) && !empty($r->relevo_tarjeton)) {
                            $agrupadoDiaUnidad[$clave]['relevo'] = $r->relevo_tarjeton;
                        }
                        if (empty($agrupadoDiaUnidad[$clave]['relevo_hora']) && !empty($r->relevo_hora)) {
                            $agrupadoDiaUnidad[$clave]['relevo_hora'] = $r->relevo_hora;
                        }
                        if (empty($agrupadoDiaUnidad[$clave]['hora_cierre'])) {
                            $agrupadoDiaUnidad[$clave]['hora_cierre'] = $r->hora_encierro ?: ($r->hora_desincorporacion ?: null);
                        }
                    }
                }
            }

            // 3. Evaluar cada participación y sumar únicamente jornadas cerradas válidas
            $jornadas = [];
            foreach ($agrupadoDiaUnidad as $item) {
                $minSalida = $this->parsearHoraAMinutos($item['hora_real_salida']);
                $minRelevo = $this->parsearHoraAMinutos($item['relevo_hora']);
                $minCierre = $this->parsearHoraAMinutos($item['hora_cierre']);

                $titularNorm = $this->normalizarTarjetonParaHoras($item['titular']);
                $relevoNorm = $this->normalizarTarjetonParaHoras($item['relevo']);

                // Caso A: El conductor operó como Titular (Salida real de patio -> Relevo o Encierro/Desincorporación)
                if ($titularNorm === $tarjetonNorm && $minSalida !== null) {
                    $tieneRelevo = ($relevoNorm !== '' && $minRelevo !== null && $minRelevo > $minSalida);
                    $minFin = $tieneRelevo ? $minRelevo : ($minCierre !== null && $minCierre > $minSalida ? $minCierre : null);
                    if ($minFin !== null) {
                        $horas = round(($minFin - $minSalida) / 60, 2);
                        if ($horas > 0 && $horas <= 20) {
                            $jornadas[] = [
                                'fecha' => $item['fecha'],
                                'unidad' => $item['unidad'],
                                'rol' => 'Titular',
                                'hora_inicio' => substr((string) $item['hora_real_salida'], 0, 5),
                                'hora_fin' => substr((string) ($tieneRelevo ? $item['relevo_hora'] : $item['hora_cierre']), 0, 5),
                                'tipo_cierre' => $tieneRelevo ? 'Relevo T6' : 'Encierro / Desincorp.',
                                'horas' => $horas,
                            ];
                        }
                    }
                }

                // Caso B: El conductor entró como Relevo (Hora relevo -> Encierro/Desincorporación)
                if ($relevoNorm === $tarjetonNorm && $minRelevo !== null && $minCierre !== null && $minCierre > $minRelevo) {
                    $horas = round(($minCierre - $minRelevo) / 60, 2);
                    if ($horas > 0 && $horas <= 20) {
                        $jornadas[] = [
                            'fecha' => $item['fecha'],
                            'unidad' => $item['unidad'],
                            'rol' => 'Relevo',
                            'hora_inicio' => substr((string) $item['relevo_hora'], 0, 5),
                            'hora_fin' => substr((string) $item['hora_cierre'], 0, 5),
                            'tipo_cierre' => 'Encierro / Desincorp.',
                            'horas' => $horas,
                        ];
                    }
                }
            }

            // Ordenar jornadas de la más reciente a la más antigua
            usort($jornadas, fn ($a, $b) => strcmp($b['fecha'], $a['fecha']));

            $trabajadasDia = 0.0;
            $trabajadasQuincena = 0.0;
            $trabajadasMes = 0.0;
            $semanalHoras = 0.0;
            $totalHistorico = 0.0;
            $diasDia = [];
            $diasQuincena = [];
            $diasMes = [];

            foreach ($jornadas as $j) {
                $totalHistorico += $j['horas'];
                if ($j['fecha'] === $hoyFechaStr) {
                    $trabajadasDia += $j['horas'];
                    $diasDia[$j['fecha']] = true;
                }
                if ($j['fecha'] >= $inicioQuincena && $j['fecha'] <= $finQuincena) {
                    $trabajadasQuincena += $j['horas'];
                    $diasQuincena[$j['fecha']] = true;
                }
                if ($j['fecha'] >= $inicioMes) {
                    $trabajadasMes += $j['horas'];
                    $diasMes[$j['fecha']] = true;
                }
                if ($j['fecha'] >= $inicioSemana && $j['fecha'] <= $finSemana) {
                    $semanalHoras += $j['horas'];
                }
            }

            $diasOperadosDia = count($diasDia);
            $diasOperadosQuincena = count($diasQuincena);
            $diasOperadosMes = count($diasMes);
            $ultimaJornada = $jornadas[0] ?? null;
            $trabajadasDiaRed = round($trabajadasDia, 1);
            $trabajadasQuincenaRed = round($trabajadasQuincena, 1);
            $trabajadasMesRed = round($trabajadasMes, 1);

            return [
                'trabajadas_dia' => $trabajadasDiaRed,
                'trabajadas_quincena' => $trabajadasQuincenaRed,
                'trabajadas_mes' => $trabajadasMesRed,
                'programadas_mes' => $metaMensualProgramada,
                'porcentaje_mes' => $metaMensualProgramada > 0 ? (int) round(($trabajadasMesRed / $metaMensualProgramada) * 100) : 0,
                'ultima_jornada_horas' => $ultimaJornada ? round($ultimaJornada['horas'], 1) : 0,
                'ultima_jornada_fecha' => $ultimaJornada ? $ultimaJornada['fecha'] : null,
                'semanal_horas' => round($semanalHoras, 1),
                'promedio_dia_en_dia' => $diasOperadosDia > 0 ? round($trabajadasDia / $diasOperadosDia, 1) : 0,
                'promedio_dia_quincena' => $diasOperadosQuincena > 0 ? round($trabajadasQuincena / $diasOperadosQuincena, 1) : 0,
                'promedio_dia_horas' => $diasOperadosMes > 0 ? round($trabajadasMes / $diasOperadosMes, 1) : 0,
                'dias_operados_dia' => $diasOperadosDia,
                'dias_operados_quincena' => $diasOperadosQuincena,
                'dias_operados_mes' => $diasOperadosMes,
                'total_historico_horas' => round($totalHistorico, 1),
                'jornadas_cerradas_total' => count($jornadas),
                'jornadas_recientes' => array_slice($jornadas, 0, 35),
            ];
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::warning('Error calculando horas trabajadas del conductor: ' . $e->getMessage());
            return $resumenVacio;
        }
    }

    /**
     * Endpoint API para verificar disponibilidad de un número de tarjetón.
     * Permite reingreso si el operador previo está dado de baja.
     */
    public function verificarTarjeton($tarjeton)
    {
        $this->ensureColumnsExist();

        // Estricto: Sólo dígitos numéricos
        $tarjetonRaw = preg_replace('/\D/', '', trim((string)$tarjeton));
        if ($tarjetonRaw === '') {
            return response()->json([
                'disponible' => true,
                'es_baja' => false,
                'mensaje' => 'Si deja el campo vacío, se generará un número automáticamente.'
            ]);
        }

        // Si es puramente numérico, normalizar rellenando ceros a la izquierda a mínimo 4 dígitos (ej: "184" -> "0184")
        $tarjetonNormalizado = str_pad($tarjetonRaw, 4, '0', STR_PAD_LEFT);

        $conductor = Conductor::where('tarjeton', $tarjetonNormalizado)
            ->orWhere('tarjeton', $tarjetonRaw)
            ->first();

        if (!$conductor) {
            return response()->json([
                'disponible' => true,
                'es_baja' => false,
                'tarjeton' => $tarjetonNormalizado,
                'mensaje' => "El tarjetón {$tarjetonNormalizado} está disponible para nuevo registro."
            ]);
        }

        if ($conductor->estatus === 'baja') {
            return response()->json([
                'disponible' => true,
                'es_baja' => true,
                'tarjeton' => $conductor->tarjeton,
                'conductor' => [
                    'id' => $conductor->id,
                    'nombres' => mb_strtoupper((string)$conductor->nombres, 'UTF-8'),
                    'apellidos' => mb_strtoupper((string)$conductor->apellidos, 'UTF-8'),
                    'tipo_tarjeton' => $conductor->tipo_tarjeton,
                    'expedicion_tarjeton' => $conductor->expedicion_tarjeton,
                    'vencimiento_tarjeton' => $conductor->vencimiento_tarjeton,
                    'sexo' => $conductor->sexo,
                    'telefono' => $conductor->telefono,
                    'numero_licencia' => $conductor->numero_licencia ? mb_strtoupper((string)$conductor->numero_licencia, 'UTF-8') : null,
                    'vigencia_licencia' => $conductor->vigencia_licencia,
                    'fecha_nacimiento' => $conductor->fecha_nacimiento,
                    'fecha_ingreso' => $conductor->fecha_ingreso,
                    'fecha_reingreso' => $conductor->fecha_reingreso,
                    'fecha_contrato' => $conductor->fecha_contrato,
                    'numero_empleado' => $conductor->numero_empleado ? mb_strtoupper((string)$conductor->numero_empleado, 'UTF-8') : null,
                    'validacion_rh_daf' => (bool) ($conductor->validacion_rh_daf ?? false),
                    'referencia_1' => $conductor->referencia_1 ? mb_strtoupper((string)$conductor->referencia_1, 'UTF-8') : null,
                    'referencia_2' => $conductor->referencia_2 ? mb_strtoupper((string)$conductor->referencia_2, 'UTF-8') : null,
                ],
                'mensaje' => "El tarjetón {$conductor->tarjeton} perteneció a {$conductor->nombres} {$conductor->apellidos} (dado de baja). Al guardar, se reactivará su expediente."
            ]);
        }

        // Operador activo o inhabilitado
        return response()->json([
            'disponible' => false,
            'es_baja' => false,
            'tarjeton' => $conductor->tarjeton,
            'conductor' => [
                'id' => $conductor->id,
                'nombres' => mb_strtoupper((string)$conductor->nombres, 'UTF-8'),
                'apellidos' => mb_strtoupper((string)$conductor->apellidos, 'UTF-8'),
                'estatus' => $conductor->estatus,
            ],
            'mensaje' => "El tarjetón {$conductor->tarjeton} ya está asignado al operador activo {$conductor->nombres} {$conductor->apellidos}."
        ]);
    }

    public function store(Request $request)
    {
        $this->ensureColumnsExist();

        $request->validate([
            'nombres' => 'required|string|max:100',
            'apellidos' => 'required|string|max:100',
            'tarjeton' => 'nullable|string|max:50',
            'tipo_tarjeton' => 'required|string|max:50',
            'expedicion_tarjeton' => 'nullable|date',
            'vencimiento_tarjeton' => 'nullable|date',
            'vigencia_licencia' => 'nullable|date',
            'vencimiento_licencia' => 'nullable|date',
            'numero_licencia' => 'nullable|string|max:50',
            'fecha_contrato' => 'nullable|date',
            'numero_empleado' => 'nullable|string|max:50',
            'validacion_rh_daf' => 'nullable|boolean',
            'telefono' => 'nullable|string|digits:10',
            'sexo' => 'required|string|in:Masculino,Femenino'
        ]);

        $nombres = mb_strtoupper(trim($request->nombres), 'UTF-8');
        $apellidos = mb_strtoupper(trim($request->apellidos), 'UTF-8');
        $tarjetonInput = preg_replace('/\D/', '', trim((string)$request->tarjeton));
        $ref1 = $request->referencia_1 ? mb_strtoupper(trim($request->referencia_1), 'UTF-8') : null;
        $ref2 = $request->referencia_2 ? mb_strtoupper(trim($request->referencia_2), 'UTF-8') : null;
        $numeroLicencia = $request->filled('numero_licencia') ? mb_strtoupper(trim($request->numero_licencia), 'UTF-8') : null;
        $vigenciaLicencia = $request->vigencia_licencia ?? $request->vencimiento_licencia ?? null;
        $expedicionTarjeton = $request->expedicion_tarjeton ?: null;
        $vencimientoTarjeton = $request->vencimiento_tarjeton ?: null;
        $fechaContrato = $request->fecha_contrato ?: null;
        $numeroEmpleado = $request->filled('numero_empleado') ? mb_strtoupper(trim((string) $request->numero_empleado), 'UTF-8') : null;
        $validacionRhDaf = $request->has('validacion_rh_daf') ? $request->boolean('validacion_rh_daf') : false;

        if (!empty($tarjetonInput)) {
            // Normalizar a mínimo 4 dígitos si es puramente numérico
            $tarjetonFinal = str_pad($tarjetonInput, 4, '0', STR_PAD_LEFT);

            // Buscar si ya existe ese tarjetón
            $conductorExistente = Conductor::where('tarjeton', $tarjetonFinal)
                ->orWhere('tarjeton', $tarjetonInput)
                ->first();

            if ($conductorExistente) {
                if ($conductorExistente->estatus !== 'baja') {
                    return response()->json([
                        'message' => "El tarjetón {$conductorExistente->tarjeton} ya se encuentra asignado al operador activo {$conductorExistente->nombres} {$conductorExistente->apellidos}. No se permiten duplicados.",
                        'errors' => [
                            'tarjeton' => ["El tarjetón {$conductorExistente->tarjeton} ya pertenece a un operador activo."]
                        ]
                    ], 422);
                }

                // Es un operador dado de baja: HACER REINGRESO reactivando el registro existente
                $conductor = $conductorExistente;
                $conductor->nombres = $nombres;
                $conductor->apellidos = $apellidos;
                $conductor->tarjeton = $tarjetonFinal;
                $conductor->tipo_tarjeton = trim($request->tipo_tarjeton);
                $conductor->expedicion_tarjeton = $expedicionTarjeton ?? $conductor->expedicion_tarjeton;
                $conductor->vencimiento_tarjeton = $vencimientoTarjeton ?? $conductor->vencimiento_tarjeton;
                $conductor->estado_servicio = 'disponible';
                $conductor->estatus = 'activo';
                $conductor->numero_licencia = $numeroLicencia ?? $conductor->numero_licencia;
                $conductor->vigencia_licencia = $vigenciaLicencia ?? $conductor->vigencia_licencia;
                $conductor->sexo = $request->sexo ?? $conductor->sexo;
                $conductor->fecha_nacimiento = $request->fecha_nacimiento ?? $conductor->fecha_nacimiento;
                $conductor->telefono = $request->telefono ?? $conductor->telefono;
                $conductor->referencia_1 = $ref1 ?? $conductor->referencia_1;
                $conductor->referencia_2 = $ref2 ?? $conductor->referencia_2;
                $conductor->fecha_contrato = $fechaContrato ?? $conductor->fecha_contrato;
                $conductor->numero_empleado = $numeroEmpleado ?? $conductor->numero_empleado;
                $conductor->validacion_rh_daf = $request->has('validacion_rh_daf') ? $validacionRhDaf : (bool) ($conductor->validacion_rh_daf ?? false);
                
                // Conservar la fecha de ingreso original y registrar la nueva fecha como fecha de reingreso
                if (empty($conductor->fecha_ingreso)) {
                    $conductor->fecha_ingreso = $request->fecha_ingreso ?? date('Y-m-d');
                }
                $conductor->fecha_reingreso = $request->fecha_reingreso ?? $request->fecha_ingreso ?? date('Y-m-d');

                $conductor->faltas = 0;
                $conductor->retardos = 0;
                $conductor->accidentes_siniestros = 0;
                $conductor->amonestaciones = 0;
                $conductor->reconocimientos = 0;
                $conductor->permutas = 0;
                $conductor->permisos = 0;
                $conductor->faltas_detalle = [];
                $conductor->retardos_detalle = [];
                $conductor->amonestaciones_detalle = [];
                $conductor->reconocimientos_detalle = [];
                $conductor->permisos_detalle = [];
                $conductor->permutas_detalle = [];
                $conductor->accidentes_siniestros_detalle = [];
                $conductor->descansos_detalle = [];
                $conductor->vacaciones_detalle = [];
                $conductor->incapacidades_detalle = [];
                $conductor->capacitaciones_detalle = [];
                $conductor->condicionamientos_medicos = null;
                $conductor->condicionamientos_juridicos = null;
                $conductor->observaciones = null;
                $conductor->evaluacion = null;
                $conductor->save();

                BitacoraConductorHelper::registrarAccion(
                    $conductor->id,
                    $conductor->tarjeton,
                    $conductor->nombres . ' ' . $conductor->apellidos,
                    'REINGRESO',
                    "Reingreso de operador con Tarjetón {$conductor->tarjeton} ({$conductor->tipo_tarjeton})",
                    $request
                );

                return response()->json([
                    'message' => 'Operador reingresado correctamente',
                    'conductor' => $conductor,
                    'es_reingreso' => true
                ], 200);
            }

            // Tarjetón manual nuevo (no existía en base de datos)
            $tarjetonGenerado = $tarjetonFinal;
        } else {
            // Generar tarjetón de forma automática
            $maxNum = 0;
            $existingTarjetones = DB::table('conductores')->pluck('tarjeton');
            foreach ($existingTarjetones as $t) {
                preg_match_all('/\d+/', (string)$t, $matches);
                if (!empty($matches[0])) {
                    foreach ($matches[0] as $numStr) {
                        $n = (int)$numStr;
                        if ($n > $maxNum) {
                            $maxNum = $n;
                        }
                    }
                }
            }
            
            $nuevoNumero = $maxNum > 0 ? $maxNum + 1 : 1;
            $tarjetonGenerado = str_pad($nuevoNumero, 4, '0', STR_PAD_LEFT);

            // Asegurar unicidad si por algún motivo existe
            while (DB::table('conductores')->where('tarjeton', $tarjetonGenerado)->exists()) {
                $nuevoNumero++;
                $tarjetonGenerado = str_pad($nuevoNumero, 4, '0', STR_PAD_LEFT);
            }
        }

        $conductor = Conductor::create([
            'nombres' => $nombres,
            'apellidos' => $apellidos,
            'tarjeton' => $tarjetonGenerado,
            'tipo_tarjeton' => trim($request->tipo_tarjeton),
            'expedicion_tarjeton' => $expedicionTarjeton,
            'vencimiento_tarjeton' => $vencimientoTarjeton,
            'estado_servicio' => 'disponible',
            'estatus' => 'activo',
            'numero_licencia' => $numeroLicencia,
            'vigencia_licencia' => $vigenciaLicencia,
            'sexo' => $request->sexo ?? null,
            'fecha_nacimiento' => $request->fecha_nacimiento ?? null,
            'telefono' => $request->telefono ?? null,
            'referencia_1' => $ref1,
            'referencia_2' => $ref2,
            'fecha_ingreso' => $request->fecha_ingreso ?? null,
            'fecha_contrato' => $fechaContrato,
            'numero_empleado' => $numeroEmpleado,
            'validacion_rh_daf' => $validacionRhDaf,
            'amonestaciones_detalle' => [],
            'reconocimientos_detalle' => [],
            'capacitaciones_detalle' => [],
            'condicionamientos_medicos' => null,
        ]);

        BitacoraConductorHelper::registrarAccion(
            $conductor->id,
            $conductor->tarjeton,
            $conductor->nombres . ' ' . $conductor->apellidos,
            'CREACION',
            "Registro de nuevo operador con Tarjetón {$conductor->tarjeton} ({$conductor->tipo_tarjeton})",
            $request
        );

        return response()->json([
            'message' => 'Operador registrado correctamente',
            'conductor' => $conductor,
            'es_reingreso' => false
        ], 201);
    }

    public function update(Request $request, $id)
    {
        $this->ensureColumnsExist();

        $conductor = Conductor::findOrFail($id);

        $request->validate([
            'nombres' => 'sometimes|required|string|max:100',
            'apellidos' => 'sometimes|required|string|max:100',
            'tipo_tarjeton' => 'sometimes|required|string|max:50',
            'expedicion_tarjeton' => 'sometimes|nullable|date',
            'vencimiento_tarjeton' => 'sometimes|nullable|date',
            'estado_servicio' => 'sometimes|required|string|in:disponible,en_servicio,falta,maniobrista,permuta,incapacidad,descanso',
            'ultima_capacitacion' => 'sometimes|nullable|date',
            'proxima_capacitacion' => 'sometimes|nullable|date',
            'accidentes_siniestros' => 'sometimes|integer|min:0',
            'faltas' => 'sometimes|integer|min:0',
            'retardos' => 'sometimes|integer|min:0',
            'amonestaciones' => 'sometimes|integer|min:0',
            'reconocimientos' => 'sometimes|integer|min:0',
            'condicionamientos_medicos' => 'sometimes|nullable|string|max:255',
            'condicionamientos_juridicos' => 'sometimes|nullable|string|max:255',
            'permutas' => 'sometimes|integer|min:0',
            'permisos' => 'sometimes|integer|min:0',
            'evaluacion' => 'sometimes|nullable|string|max:100',
            'observaciones' => 'sometimes|nullable|string|max:500',
            'numero_licencia' => 'sometimes|nullable|string|max:50',
            'vigencia_licencia' => 'sometimes|nullable|date',
            'vencimiento_licencia' => 'sometimes|nullable|date',
            'sexo' => 'sometimes|required|string|in:Masculino,Femenino',
            'fecha_nacimiento' => 'sometimes|nullable|date',
            'telefono' => 'sometimes|nullable|string|digits:10',
            'referencia_1' => 'sometimes|nullable|string|max:200',
            'referencia_2' => 'sometimes|nullable|string|max:200',
            'fecha_ingreso' => 'sometimes|nullable|date',
            'fecha_reingreso' => 'sometimes|nullable|date',
            'fecha_contrato' => 'sometimes|nullable|date',
            'numero_empleado' => 'sometimes|nullable|string|max:50',
            'validacion_rh_daf' => 'sometimes|nullable|boolean',
            'amonestaciones_detalle' => 'sometimes|array',
            'reconocimientos_detalle' => 'sometimes|array',
            'permisos_detalle' => 'sometimes|array',
            'permutas_detalle' => 'sometimes|array',
            'accidentes_siniestros_detalle' => 'sometimes|array',
            'retardos_detalle' => 'sometimes|array',
            'capacitaciones_detalle' => 'sometimes|nullable|array'
        ]);

        if ($request->has('nombres')) {
            $conductor->nombres = mb_strtoupper(trim($request->nombres), 'UTF-8');
        }

        if ($request->has('apellidos')) {
            $conductor->apellidos = mb_strtoupper(trim($request->apellidos), 'UTF-8');
        }

        if ($request->has('tipo_tarjeton')) {
            $conductor->tipo_tarjeton = trim($request->tipo_tarjeton);
        }

        if ($request->has('estado_servicio')) {
            $nuevoEstado = $request->estado_servicio;
            $conductor->estado_servicio = $nuevoEstado;

            // Lógica de Bitácora de Asistencias Diarias (Itinerario)
            if (in_array($nuevoEstado, ['falta', 'descanso', 'vacaciones', 'incapacidad'])) {
                $campo = $nuevoEstado === 'falta' ? 'faltas_detalle' : 
                         ($nuevoEstado === 'descanso' ? 'descansos_detalle' : 
                         ($nuevoEstado === 'vacaciones' ? 'vacaciones_detalle' : 'incapacidades_detalle'));
                
                $hoy = date('Y-m-d');
                $rawDetalle = $conductor->$campo;
                $detalle = [];
                if (is_array($rawDetalle)) $detalle = $rawDetalle;
                elseif (is_string($rawDetalle) && !empty($rawDetalle)) {
                    $parsed = json_decode($rawDetalle, true);
                    if (is_array($parsed)) $detalle = $parsed;
                }
                
                $existe = false;
                foreach ($detalle as $item) {
                    if (isset($item['fecha']) && $item['fecha'] === $hoy) {
                        $existe = true; break;
                    }
                }
                
                if (!$existe) {
                    $detalle[] = [
                        'id' => $nuevoEstado . '_' . time() . '_' . random_int(1000, 9999),
                        'fecha' => $hoy,
                        'motivo' => 'Asignado desde Mesa de Control',
                        'estado' => 'pendiente',
                        'justificada' => false
                    ];
                    $conductor->$campo = $detalle;
                    if ($nuevoEstado === 'falta') {
                        $conductor->faltas = ((int)($conductor->faltas ?? 0)) + 1;
                    }
                }
            }

            // Si el nuevo estado NO es en_servicio, y el conductor estaba asignado a alguna unidad,
            // desvincular al conductor de la unidad
            if ($nuevoEstado !== 'en_servicio') {
                DB::table('informacion_operativa')
                    ->where('numero_tarjeton', $conductor->tarjeton)
                    ->update([
                        'numero_tarjeton' => null,
                        'nombre_conductor' => null
                    ]);
            }
        }

        $kardexFields = [
            'ultima_capacitacion',
            'proxima_capacitacion',
            'accidentes_siniestros',
            'faltas',
            'retardos',
            'amonestaciones',
            'reconocimientos',
            'condicionamientos_juridicos',
            'permutas',
            'permisos',
            'evaluacion',
            'observaciones',
            'expedicion_tarjeton',
            'vencimiento_tarjeton',
            'numero_licencia',
            'vigencia_licencia',
            'sexo',
            'fecha_nacimiento',
            'telefono',
            'referencia_1',
            'referencia_2',
            'fecha_ingreso',
            'fecha_reingreso',
            'fecha_contrato',
            'numero_empleado',
            'validacion_rh_daf',
            'condicionamientos_medicos',
            'amonestaciones_detalle',
            'reconocimientos_detalle',
            'permisos_detalle',
            'permutas_detalle',
            'accidentes_siniestros_detalle',
            'retardos_detalle',
            'capacitaciones_detalle'
        ];

        foreach ($kardexFields as $field) {
            if ($request->has($field)) {
                $val = $request->$field;
                if (in_array($field, ['referencia_1', 'referencia_2', 'numero_licencia', 'numero_empleado']) && is_string($val)) {
                    $val = trim($val);
                    $val = $val !== '' ? mb_strtoupper($val, 'UTF-8') : null;
                } elseif (in_array($field, ['expedicion_tarjeton', 'vencimiento_tarjeton', 'vigencia_licencia', 'fecha_nacimiento', 'fecha_ingreso', 'fecha_reingreso', 'fecha_contrato']) && $val === '') {
                    $val = null;
                } elseif ($field === 'validacion_rh_daf') {
                    $val = filter_var($val, FILTER_VALIDATE_BOOLEAN);
                }
                $conductor->$field = $val;
            }
        }
        if ($request->has('capacitaciones_detalle')) {
            $caps = is_array($request->capacitaciones_detalle) ? $request->capacitaciones_detalle : [];
            $fechasValidas = [];
            foreach ($caps as $cap) {
                if (is_array($cap) && !empty($cap['fecha'])) {
                    $fStr = substr((string) $cap['fecha'], 0, 10);
                    if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $fStr)) {
                        $fechasValidas[] = $fStr;
                    }
                }
            }
            if (!empty($fechasValidas)) {
                rsort($fechasValidas);
                $conductor->ultima_capacitacion = $fechasValidas[0];
            } elseif (!$request->has('ultima_capacitacion')) {
                $conductor->ultima_capacitacion = null;
            }
        }
        if (!$request->has('vigencia_licencia') && $request->has('vencimiento_licencia')) {
            $conductor->vigencia_licencia = $request->vencimiento_licencia ?: null;
        }

        $conductor->save();

        BitacoraConductorHelper::registrarAccion(
            $conductor->id,
            $conductor->tarjeton,
            $conductor->nombres . ' ' . $conductor->apellidos,
            'EDICION',
            "Actualización de datos del operador (estatus: " . ($conductor->estatus ?? 'activo') . ", servicio: " . ($conductor->estado_servicio ?? 'disponible') . ")",
            $request
        );

        return response()->json([
            'message' => 'Operador actualizado correctamente',
            'conductor' => $conductor
        ]);
    }

    public function uploadFoto(Request $request, $id)
    {
        $this->ensureColumnsExist();
        
        $request->validate([
            'foto' => 'required|image|max:5120' // Max 5MB
        ]);

        $conductor = Conductor::findOrFail($id);

        if ($request->hasFile('foto')) {
            $file = $request->file('foto');
            $fileContent = $file->getContent();
            $base64 = 'data:' . $file->getMimeType() . ';base64,' . base64_encode($fileContent);
            
            $conductor->foto = $base64;
            $conductor->save();

            BitacoraConductorHelper::registrarAccion(
                $conductor->id,
                $conductor->tarjeton,
                $conductor->nombres . ' ' . $conductor->apellidos,
                'SUBIR_FOTO',
                "Actualización de fotografía oficial del operador",
                $request
            );

            return response()->json([
                'message' => 'Foto subida exitosamente',
                'foto_url' => $conductor->foto,
                'conductor' => $conductor
            ]);
        }

        return response()->json(['message' => 'No se proporcionó ninguna imagen'], 400);
    }

    public function uploadQr(Request $request, $id)
    {
        $request->validate([
            'qr' => 'required|image|max:5120' // Max 5MB
        ]);

        $conductor = Conductor::findOrFail($id);

        if ($request->hasFile('qr')) {
            $file = $request->file('qr');
            $fileContent = $file->getContent();
            $base64 = 'data:' . $file->getMimeType() . ';base64,' . base64_encode($fileContent);
            
            $conductor->qr_documento = $base64;
            $conductor->save();

            BitacoraConductorHelper::registrarAccion(
                $conductor->id,
                $conductor->tarjeton,
                $conductor->nombres . ' ' . $conductor->apellidos,
                'SUBIR_QR',
                "Actualización de documento QR del operador",
                $request
            );

            return response()->json([
                'message' => 'Código QR subido exitosamente',
                'qr_url' => $conductor->qr_documento,
                'conductor' => $conductor
            ]);
        }

        return response()->json(['message' => 'No se proporcionó ninguna imagen'], 400);
    }

    public function darDeBaja(Request $request, $id)
    {
        $this->ensureColumnsExist();

        $conductor = Conductor::findOrFail($id);
        $conductor->estatus = 'baja';
        $conductor->estado_servicio = null;
        $conductor->tipo_tarjeton = null;
        $conductor->save();

        BitacoraConductorHelper::registrarAccion(
            $conductor->id,
            $conductor->tarjeton,
            $conductor->nombres . ' ' . $conductor->apellidos,
            'BAJA',
            "Baja de operador en el sistema. " . ($request->motivo ? "Motivo: {$request->motivo}" : "Sin motivo registrado"),
            $request
        );

        return response()->json([
            'message' => 'Operador dado de baja correctamente',
            'conductor' => $conductor
        ]);
    }

    /**
     * Sube un documento justificante para una falta y la descuenta de las faltas activas.
     */
    public function justificarFalta(Request $request, $id)
    {
        $this->ensureColumnsExist();

        $request->validate([
            'justificante' => 'required|file|mimes:pdf,jpg,jpeg,png,webp|max:25600', // Max 25MB
            'falta_id' => 'nullable|string',
            'falta_index' => 'nullable|integer',
            'observaciones' => 'nullable|string|max:1000',
            'fecha_falta' => 'nullable|string',
            'motivo_falta' => 'nullable|string',
        ]);

        $conductor = Conductor::findOrFail($id);

        // Validar plazo de 3 días naturales para poder justificar (omitido para Administradores)
        $user = $request->user() ?: auth('sanctum')->user();
        $isAdmin = false;
        if ($user) {
            $roleCode = strtoupper(trim($user->role->codigo ?? $user->rol ?? ''));
            if ($roleCode === 'ADMINISTRADOR') {
                $isAdmin = true;
            }
        }

        $rawDetalle = $conductor->faltas_detalle;
        $detalleCheck = [];
        if (is_array($rawDetalle)) {
            $detalleCheck = $rawDetalle;
        } elseif (is_string($rawDetalle) && !empty($rawDetalle)) {
            $parsed = json_decode($rawDetalle, true);
            if (is_array($parsed)) $detalleCheck = $parsed;
        }

        $faltaIndexCheck = $request->input('falta_index');
        $faltaIdCheck = $request->input('falta_id');
        $fechaFaltaCheck = $request->input('fecha_falta');
        $esVirtualCheck = $faltaIdCheck && str_starts_with((string)$faltaIdCheck, 'virtual_falta_');
        $targetFecha = null;

        // 1. Si viene un ID real (no virtual), buscar fecha por ID en detalleCheck
        if ($faltaIdCheck && !$esVirtualCheck) {
            foreach ($detalleCheck as $item) {
                if (isset($item['id']) && (string)$item['id'] === (string)$faltaIdCheck) {
                    $targetFecha = $item['fecha'] ?? null;
                    break;
                }
            }
        }

        // 2. Si no se encontró por ID o es virtual, usar la fecha explícita enviada
        if (!$targetFecha && $fechaFaltaCheck) {
            $targetFecha = $fechaFaltaCheck;
        }

        // 3. Si no hay ID ni fecha, pero el índice es válido y NO es virtual
        if (!$targetFecha && $faltaIndexCheck !== null && !$esVirtualCheck && isset($detalleCheck[$faltaIndexCheck])) {
            $targetFecha = $detalleCheck[$faltaIndexCheck]['fecha'] ?? null;
        }

        if (!$targetFecha) {
            $targetFecha = date('Y-m-d');
        }

        if (!$isAdmin && $targetFecha && $targetFecha !== 'Fecha sin registrar') {
            $faltaTs = strtotime(substr($targetFecha, 0, 10));
            $todayTs = strtotime(date('Y-m-d'));
            if ($faltaTs !== false) {
                $diasDiferencia = (int)floor(($todayTs - $faltaTs) / 86400);
                if ($diasDiferencia > 3) {
                    return response()->json([
                        'message' => 'El plazo límite de 3 días para justificar esta falta ha expirado. Esta falta ya no es justificable.'
                    ], 422);
                }
            }
        }

        if ($request->hasFile('justificante')) {
            $file = $request->file('justificante');
            $extension = strtolower($file->extension() ?: $file->guessExtension() ?: 'pdf');
            $allowedExtensions = ['pdf', 'jpg', 'jpeg', 'png', 'webp'];
            if (!in_array($extension, $allowedExtensions, true)) {
                $extension = 'pdf';
            }
            $safeOriginalName = htmlspecialchars(basename($file->getClientOriginalName()), ENT_QUOTES, 'UTF-8');
            $filename = 'justificante_' . (int)$id . '_' . time() . '_' . bin2hex(random_bytes(4)) . '.' . $extension;
            
            // Asegurar creación de directorios
            $dirPublic = storage_path('app/public/justificantes');
            $dirStorage = public_path('storage/justificantes');
            $dirApp = storage_path('app/justificantes');
            if (!file_exists($dirPublic)) @mkdir($dirPublic, 0777, true);
            if (!file_exists($dirStorage)) @mkdir($dirStorage, 0777, true);
            if (!file_exists($dirApp)) @mkdir($dirApp, 0777, true);

            $path = $file->storeAs('justificantes', $filename, 'public');

            // Copiar explícitamente para garantizar redundancia en todos los directorios
            $fullStoredPath = storage_path('app/public/' . $path);
            if (file_exists($fullStoredPath)) {
                @copy($fullStoredPath, public_path('storage/justificantes/' . $filename));
                @copy($fullStoredPath, storage_path('app/justificantes/' . $filename));
            }

            $rawDetalle = $conductor->faltas_detalle;
            $detalle = [];
            if (is_array($rawDetalle)) {
                $detalle = $rawDetalle;
            } elseif (is_string($rawDetalle) && !empty($rawDetalle)) {
                $parsed = json_decode($rawDetalle, true);
                if (is_array($parsed)) $detalle = $parsed;
            }

            $faltaIndex = $request->input('falta_index');
            $faltaId = $request->input('falta_id');
            $fechaFalta = $request->input('fecha_falta');
            $esVirtual = $faltaId && str_starts_with((string)$faltaId, 'virtual_falta_');
            $updated = false;

            // 1. Buscar por ID exacto si no es virtual
            if ($faltaId && !$esVirtual) {
                foreach ($detalle as $idx => &$item) {
                    if (isset($item['id']) && (string)$item['id'] === (string)$faltaId) {
                        $item['estado'] = 'justificada';
                        $item['justificada'] = true;
                        $item['justificante_url'] = '/api/justificantes/' . $filename;
                        $item['justificante_nombre'] = $safeOriginalName;
                        $item['justificante_fecha'] = date('Y-m-d H:i');
                        $item['observaciones_justificacion'] = $request->input('observaciones') ?: 'Justificante adjuntado correctamente';
                        $updated = true;
                        break;
                    }
                }
                unset($item);
            }

            // 2. Si no se encontró por ID y NO es virtual pero hay fecha, buscar en detalle una falta pendiente con esa fecha
            if (!$updated && $fechaFalta && !$esVirtual) {
                foreach ($detalle as $idx => &$item) {
                    $itemFecha = isset($item['fecha']) ? substr((string)$item['fecha'], 0, 10) : '';
                    $targetFechaLimpia = substr((string)$fechaFalta, 0, 10);
                    $yaJust = (isset($item['estado']) && $item['estado'] === 'justificada') || !empty($item['justificada']);
                    if (!$yaJust && $itemFecha === $targetFechaLimpia) {
                        $item['estado'] = 'justificada';
                        $item['justificada'] = true;
                        $item['justificante_url'] = '/api/justificantes/' . $filename;
                        $item['justificante_nombre'] = $safeOriginalName;
                        $item['justificante_fecha'] = date('Y-m-d H:i');
                        $item['observaciones_justificacion'] = $request->input('observaciones') ?: 'Justificante adjuntado correctamente';
                        $updated = true;
                        break;
                    }
                }
                unset($item);
            }

            // 3. Si no se encontró por ID ni fecha, y falta_index es válido y NO es virtual
            if (!$updated && $faltaIndex !== null && !$esVirtual && isset($detalle[$faltaIndex])) {
                $detalle[$faltaIndex]['estado'] = 'justificada';
                $detalle[$faltaIndex]['justificada'] = true;
                $detalle[$faltaIndex]['justificante_url'] = '/api/justificantes/' . $filename;
                $detalle[$faltaIndex]['justificante_nombre'] = $safeOriginalName;
                $detalle[$faltaIndex]['justificante_fecha'] = date('Y-m-d H:i');
                $detalle[$faltaIndex]['observaciones_justificacion'] = $request->input('observaciones') ?: 'Justificante adjuntado correctamente';
                $updated = true;
            }

            // 4. Si la falta era virtual o nueva, agregar el nuevo registro formal
            if (!$updated) {
                $detalle[] = [
                    'id' => 'falta_' . time() . '_' . random_int(1000, 9999),
                    'fecha' => $fechaFalta ?: date('Y-m-d'),
                    'motivo' => $request->input('motivo_falta') ?: 'Falta registrada',
                    'estado' => 'justificada',
                    'justificada' => true,
                    'justificante_url' => '/api/justificantes/' . $filename,
                    'justificante_nombre' => $safeOriginalName,
                    'justificante_fecha' => date('Y-m-d H:i'),
                    'observaciones_justificacion' => $request->input('observaciones') ?: 'Justificante adjuntado correctamente',
                ];
            }

            $conductor->faltas_detalle = array_values($detalle);

            $pendientesCount = 0;
            foreach ($detalle as $item) {
                $esJust = (!empty($item['justificada'])) || (isset($item['estado']) && $item['estado'] === 'justificada');
                if (!$esJust && (!isset($item['estado']) || $item['estado'] !== 'retardo')) {
                    $pendientesCount++;
                }
            }
            $conductor->faltas = $pendientesCount;

            // Reevaluar regla de 4 faltas en 30 días tras justificar
            $conductor->limpiarMemoizedVentanaFaltas();
            $eval = $conductor->evaluarInhabilitacionFaltas(true);

            if (!$eval['inhabilitado']) {
                if ($conductor->estatus === 'inhabilitado') {
                    $conductor->estatus = 'activo';
                }
                $estaAsignado = $this->verificarConductorAsignadoOperativa($conductor->tarjeton);
                if ($conductor->estado_servicio === 'falta' || is_null($conductor->estado_servicio) || $conductor->estado_servicio === 'disponible') {
                    $conductor->estado_servicio = $estaAsignado ? 'en_servicio' : 'disponible';
                }
            }

            $conductor->save();

            BitacoraConductorHelper::registrarAccion(
                $conductor->id,
                $conductor->tarjeton,
                $conductor->nombres . ' ' . $conductor->apellidos,
                'FALTA_JUSTIFICADA',
                "Falta justificada. Comprobante adjuntado: " . ($safeOriginalName ?? 'documento.pdf') . ($request->input('observaciones') ? " - Obs: {$request->input('observaciones')}" : ""),
                $request
            );

            return response()->json([
                'status' => 'success',
                'message' => 'Falta justificada correctamente. El comprobante fue almacenado y la falta fue descontada del historial activo.',
                'justificante_url' => '/api/justificantes/' . $filename,
                'conductor' => $conductor
            ], 200);
        }

        return response()->json(['status' => 'error', 'message' => 'No se proporcionó ningún archivo justificante.'], 400);
    }

    /**
     * Convierte una falta pendiente en un retardo.
     */
    public function marcarRetardo(Request $request, $id)
    {
        $this->ensureColumnsExist();

        $request->validate([
            'falta_id' => 'nullable|string',
            'falta_index' => 'nullable|integer',
            'fecha_falta' => 'nullable|string',
            'motivo_falta' => 'nullable|string',
        ]);

        $conductor = Conductor::findOrFail($id);

        $rawDetalle = $conductor->faltas_detalle;
        $detalle = [];
        if (is_array($rawDetalle)) {
            $detalle = $rawDetalle;
        } elseif (is_string($rawDetalle) && !empty($rawDetalle)) {
            $parsed = json_decode($rawDetalle, true);
            if (is_array($parsed)) $detalle = $parsed;
        }

        $faltaIndex = $request->input('falta_index');
        $faltaId = $request->input('falta_id');
        $fechaFaltaInput = $request->input('fecha_falta');
        $esVirtual = $faltaId && str_starts_with((string)$faltaId, 'virtual_falta_');
        $updated = false;

        $fechaFalta = null;

        // 1. Determinar la fecha de la falta a convertir
        if ($faltaId && !$esVirtual) {
            foreach ($detalle as $item) {
                if (isset($item['id']) && (string)$item['id'] === (string)$faltaId) {
                    $fechaFalta = $item['fecha'] ?? null;
                    break;
                }
            }
        }
        if (!$fechaFalta && $fechaFaltaInput) {
            $fechaFalta = $fechaFaltaInput;
        }
        if (!$fechaFalta && $faltaIndex !== null && !$esVirtual && isset($detalle[$faltaIndex])) {
            $fechaFalta = $detalle[$faltaIndex]['fecha'] ?? null;
        }
        if (!$fechaFalta) {
            $fechaFalta = date('Y-m-d');
        }

        // 2. Validar que no exista ya un retardo en esa misma fecha dentro de faltas_detalle
        foreach ($detalle as $idx => $item) {
            if (isset($item['fecha']) && $item['fecha'] === $fechaFalta && isset($item['estado']) && $item['estado'] === 'retardo') {
                return response()->json([
                    'status' => 'error',
                    'message' => 'El operador ya tiene un retardo registrado para el día ' . $fechaFalta . '. Solo se permite un retardo por día.'
                ], 400);
            }
        }

        // 3. Validar también en retardos_detalle por si acaso
        $rawRetardos = $conductor->retardos_detalle;
        $retardosList = is_string($rawRetardos) ? json_decode($rawRetardos, true) : (is_array($rawRetardos) ? $rawRetardos : []);
        foreach ($retardosList as $r) {
            if (isset($r['fecha']) && $r['fecha'] === $fechaFalta) {
                return response()->json([
                    'status' => 'error',
                    'message' => 'El operador ya tiene un retardo registrado para el día ' . $fechaFalta . '. Solo se permite un retardo por día.'
                ], 400);
            }
        }

        // 4. Actualizar por ID exacto si no es virtual
        if ($faltaId && !$esVirtual) {
            foreach ($detalle as $idx => &$item) {
                if (isset($item['id']) && (string)$item['id'] === (string)$faltaId) {
                    $item['estado'] = 'retardo';
                    $item['justificada'] = false; 
                    $item['observaciones_justificacion'] = 'Convertido a retardo el ' . date('Y-m-d H:i');
                    $updated = true;
                    break;
                }
            }
            unset($item);
        }

        // 5. Si no se encontró por ID y NO es virtual, buscar por fecha en detalle
        if (!$updated && $fechaFalta && !$esVirtual) {
            foreach ($detalle as $idx => &$item) {
                $itemFecha = isset($item['fecha']) ? substr((string)$item['fecha'], 0, 10) : '';
                $targetFechaLimpia = substr((string)$fechaFalta, 0, 10);
                if ($itemFecha === $targetFechaLimpia && ($item['estado'] ?? '') !== 'retardo') {
                    $item['estado'] = 'retardo';
                    $item['justificada'] = false;
                    $item['observaciones_justificacion'] = 'Convertido a retardo el ' . date('Y-m-d H:i');
                    $updated = true;
                    break;
                }
            }
            unset($item);
        }

        // 6. Si no se encontró por ID ni fecha, y falta_index es válido y NO es virtual
        if (!$updated && $faltaIndex !== null && !$esVirtual && isset($detalle[$faltaIndex])) {
            $detalle[$faltaIndex]['estado'] = 'retardo';
            $detalle[$faltaIndex]['justificada'] = false;
            $detalle[$faltaIndex]['observaciones_justificacion'] = 'Convertido a retardo el ' . date('Y-m-d H:i');
            $updated = true;
        }

        if (!$updated) {
            $detalle[] = [
                'id' => 'retardo_' . time() . '_' . random_int(1000, 9999),
                'fecha' => $fechaFalta,
                'motivo' => ($request->input('motivo_falta') ?: 'Falta registrada') . ' (Convertido a retardo)',
                'estado' => 'retardo',
                'justificada' => false,
                'observaciones_justificacion' => 'Convertido a retardo el ' . date('Y-m-d H:i'),
            ];
        }

        $conductor->faltas_detalle = array_values($detalle);

        // Limpiar asistencia manual si existía para la fecha del retardo
        if (!empty($conductor->asistencias_detalle)) {
            $arrAsist = is_string($conductor->asistencias_detalle) ? (json_decode($conductor->asistencias_detalle, true) ?: []) : (is_array($conductor->asistencias_detalle) ? $conductor->asistencias_detalle : []);
            $conductor->asistencias_detalle = array_values(array_filter($arrAsist, fn($item) => ($item['fecha'] ?? '') !== $fechaFalta));
        }

        $pendientesCount = 0;
        foreach ($detalle as $item) {
            $esJust = (!empty($item['justificada'])) || (isset($item['estado']) && $item['estado'] === 'justificada');
            if (!$esJust && (!isset($item['estado']) || $item['estado'] !== 'retardo')) {
                $pendientesCount++;
            }
        }
        $conductor->faltas = $pendientesCount;
        $conductor->retardos = (int)$conductor->retardos + 1;

        // Reevaluar regla de 4 faltas en 30 días tras justificar/retardo
        $conductor->limpiarMemoizedVentanaFaltas();
        $eval = $conductor->evaluarInhabilitacionFaltas(true);

        if (!$eval['inhabilitado']) {
            if ($conductor->estatus === 'inhabilitado') {
                $conductor->estatus = 'activo';
            }
            $estaAsignado = $this->verificarConductorAsignadoOperativa($conductor->tarjeton);
            if ($conductor->estado_servicio === 'falta' || is_null($conductor->estado_servicio) || $conductor->estado_servicio === 'disponible') {
                $conductor->estado_servicio = $estaAsignado ? 'en_servicio' : 'disponible';
            }
        }

        $conductor->save();

        BitacoraConductorHelper::registrarAccion(
            $conductor->id,
            $conductor->tarjeton,
            $conductor->nombres . ' ' . $conductor->apellidos,
            'RETARDO',
            "Falta convertida a retardo para la fecha " . ($fechaFalta ?? date('Y-m-d')),
            $request
        );

        return response()->json([
            'status' => 'success',
            'message' => 'Falta convertida a retardo correctamente. Se descontó la falta y sumó al historial de retardos.',
            'conductor' => $conductor
        ], 200);
    }

    /**
     * Registra una falta con fecha y motivo detallado para un conductor.
     */
    public function agregarFalta(Request $request, $id)
    {
        $this->ensureColumnsExist();

        // Normalizar nombres de campos: soportar tanto 'fecha' como 'fecha_falta', y 'motivo' como 'motivo_falta'
        if (!$request->has('fecha') && $request->has('fecha_falta')) {
            $request->merge(['fecha' => $request->input('fecha_falta')]);
        }
        if (!$request->has('motivo') && $request->has('motivo_falta')) {
            $request->merge(['motivo' => $request->input('motivo_falta')]);
        }

        $request->validate([
            'fecha' => 'required|date',
            'motivo' => 'nullable|string|max:255',
        ]);

        $fechaInput = substr((string)$request->input('fecha'), 0, 10);
        $hoyMexico = \Carbon\Carbon::today('America/Mexico_City')->toDateString();
        if ($fechaInput > $hoyMexico) {
            return response()->json([
                'message' => 'No es posible registrar una falta con fecha futura (' . $fechaInput . '). Solo se permiten inasistencias de hoy o días anteriores.'
            ], 422);
        }

        $conductor = is_numeric($id) ? Conductor::find($id) : null;
        if (!$conductor) {
            $conductor = Conductor::where('tarjeton', $id)
                ->orWhere('tarjeton', str_pad((string)$id, 4, '0', STR_PAD_LEFT))
                ->orWhere('tarjeton', ltrim((string)$id, '0'))
                ->firstOrFail();
        }

        $rawDetalle = $conductor->faltas_detalle;
        $detalle = [];
        if (is_array($rawDetalle)) {
            $detalle = $rawDetalle;
        } elseif (is_string($rawDetalle) && !empty($rawDetalle)) {
            $parsed = json_decode($rawDetalle, true);
            if (is_array($parsed)) $detalle = $parsed;
        }

        // Sanitizar duplicados existentes si los hubiera
        $this->limpiarDuplicadosConductor($conductor);
        $rawDetalle = $conductor->fresh()->faltas_detalle;
        $detalle = is_array($rawDetalle) ? $rawDetalle : (json_decode($rawDetalle, true) ?: []);

        $fechaLimpia = substr((string)$request->input('fecha'), 0, 10);
        $motivoInput = trim((string)($request->input('motivo') ?: 'Inasistencia no justificada'));

        // Verificar si ya existe una falta para la misma fecha
        $faltaDuplicada = null;
        foreach ($detalle as $item) {
            if (!is_array($item)) continue;
            $fFecha = isset($item['fecha']) ? substr((string)$item['fecha'], 0, 10) : '';
            if ($fFecha === $fechaLimpia) {
                $esJust = (!empty($item['justificada'])) || (isset($item['estado']) && $item['estado'] === 'justificada');
                $esRetardo = isset($item['estado']) && $item['estado'] === 'retardo';
                if (!$esJust && !$esRetardo) {
                    $faltaDuplicada = $item;
                    break;
                }
            }
        }

        if ($faltaDuplicada !== null) {
            // Ya cuenta con una falta no justificada para este día: no duplicar en el expediente
            return response()->json([
                'message' => 'El operador ya cuenta con una falta registrada para la fecha ' . $fechaLimpia . '.',
                'falta' => $faltaDuplicada,
                'faltas' => $conductor->faltas,
                'inhabilitado' => $conductor->estatus === 'inhabilitado',
                'duplicada_evitada' => true
            ], 200);
        }

        $nuevaFalta = [
            'id' => 'falta_' . time() . '_' . random_int(1000, 9999),
            'fecha' => $request->input('fecha'),
            'motivo' => $motivoInput,
            'estado' => 'pendiente',
            'justificada' => false,
        ];

        $detalle[] = $nuevaFalta;
        $conductor->faltas_detalle = $detalle;

        // Limpiar de asistencias_detalle y descansos_detalle si existían para la misma fecha
        if (!empty($conductor->asistencias_detalle)) {
            $arrAsist = is_string($conductor->asistencias_detalle) ? (json_decode($conductor->asistencias_detalle, true) ?: []) : (is_array($conductor->asistencias_detalle) ? $conductor->asistencias_detalle : []);
            $conductor->asistencias_detalle = array_values(array_filter($arrAsist, fn($item) => ($item['fecha'] ?? '') !== $fechaLimpia));
        }
        if (!empty($conductor->descansos_detalle)) {
            $arrD = is_string($conductor->descansos_detalle) ? (json_decode($conductor->descansos_detalle, true) ?: []) : (is_array($conductor->descansos_detalle) ? $conductor->descansos_detalle : []);
            $conductor->descansos_detalle = array_values(array_filter($arrD, fn($item) => ($item['fecha'] ?? '') !== $fechaLimpia));
        }

        // Recalcular conteo exacto de faltas pendientes no justificadas
        $pendientesCount = 0;
        foreach ($detalle as $item) {
            if (is_array($item)) {
                $esJust = (!empty($item['justificada'])) || (isset($item['estado']) && $item['estado'] === 'justificada');
                if (!$esJust && (!isset($item['estado']) || $item['estado'] !== 'retardo')) {
                    $pendientesCount++;
                }
            }
        }
        $conductor->faltas = $pendientesCount;

        // Evaluar regla de 4 faltas en 30 días
        $eval = $conductor->evaluarInhabilitacionFaltas();
        $fueInhabilitado = false;

        $tarjetonPad = str_pad(trim((string)$conductor->tarjeton), 4, '0', STR_PAD_LEFT);
        $tarjetonRaw = trim((string)$conductor->tarjeton);
        $tarjetonClean = ltrim($tarjetonRaw, '0');
        $tarjetonesBusqueda = array_values(array_unique(array_filter([$tarjetonRaw, $tarjetonPad, $tarjetonClean])));

        if ($eval['inhabilitado']) {
            $conductor->estatus = 'inhabilitado';
            $conductor->estado_servicio = null;
            $fueInhabilitado = true;

            // Desvincular automáticamente de cualquier unidad asignada
            if (Schema::hasTable('informacion_operativa')) {
                DB::table('informacion_operativa')
                    ->whereIn('numero_tarjeton', $tarjetonesBusqueda)
                    ->update([
                        'numero_tarjeton' => null,
                        'nombre_conductor' => null
                    ]);
                DB::table('informacion_operativa')
                    ->whereIn('relevo_tarjeton', $tarjetonesBusqueda)
                    ->update([
                        'relevo_tarjeton' => null,
                        'relevo_conductor' => null,
                        'relevo_hora' => null
                    ]);
            }
        } else {
            // Actualizar estado_servicio a 'falta' si es para la fecha operativa de hoy o si se solicita
            $fechaFalta = $request->input('fecha');
            $hoy = Carbon::today('America/Mexico_City')->toDateString();
            if ($fechaFalta === $hoy || $fechaFalta === date('Y-m-d') || $request->input('estado_servicio') === 'falta' || empty($conductor->estado_servicio) || $conductor->estado_servicio === 'disponible') {
                $conductor->estado_servicio = 'falta';

                // Desvincular de unidades en información operativa si estaba asignado
                if (Schema::hasTable('informacion_operativa')) {
                    DB::table('informacion_operativa')
                        ->whereIn('numero_tarjeton', $tarjetonesBusqueda)
                        ->update([
                            'numero_tarjeton' => null,
                            'nombre_conductor' => null
                        ]);
                    DB::table('informacion_operativa')
                        ->whereIn('relevo_tarjeton', $tarjetonesBusqueda)
                        ->update([
                            'relevo_tarjeton' => null,
                            'relevo_conductor' => null,
                            'relevo_hora' => null
                        ]);
                }
            }

            // Desvincular de reservas_autorizadas para esa fecha operativa y para hoy
            if (Schema::hasTable('reservas_autorizadas')) {
                DB::table('reservas_autorizadas')
                    ->whereIn('tarjeton', $tarjetonesBusqueda)
                    ->where(function ($q) use ($fechaFalta, $hoy) {
                        $q->where('fecha_operativa', $fechaFalta)
                          ->orWhere('fecha_operativa', $hoy);
                    })
                    ->delete();
            }
        }

        $conductor->save();

        BitacoraConductorHelper::registrarAccion(
            $conductor->id,
            $conductor->tarjeton,
            $conductor->nombres . ' ' . $conductor->apellidos,
            'FALTA_REGISTRADA',
            "Inasistencia registrada para la fecha {$request->input('fecha')}. Motivo: " . ($request->input('motivo') ?: 'Inasistencia no justificada'),
            $request
        );

        $mensaje = $fueInhabilitado
            ? 'Falta registrada correctamente. ATENCIÓN: El operador está NO ASIGNADO al acumular 4 faltas en un lapso de 30 días.'
            : 'Falta registrada correctamente.';

        return response()->json([
            'status' => 'success',
            'message' => $mensaje,
            'conductor' => $conductor,
            'inhabilitado' => $fueInhabilitado
        ], 200);
    }

    /**
     * Elimina / anula una falta del expediente del conductor (exclusivo Administradores).
     */
    public function eliminarFalta(Request $request, $id)
    {
        $this->ensureColumnsExist();

        $request->validate([
            'falta_id' => 'nullable|string',
            'falta_index' => 'nullable|integer',
            'fecha_falta' => 'nullable|string',
            'motivo_anulacion' => 'nullable|string|max:500',
        ]);

        $conductor = Conductor::findOrFail($id);

        $rawDetalle = $conductor->faltas_detalle;
        $detalle = [];
        if (is_array($rawDetalle)) {
            $detalle = $rawDetalle;
        } elseif (is_string($rawDetalle) && !empty($rawDetalle)) {
            $parsed = json_decode($rawDetalle, true);
            if (is_array($parsed)) $detalle = $parsed;
        }

        $faltaIndex = $request->input('falta_index');
        $faltaId = $request->input('falta_id');
        $fechaFalta = $request->input('fecha_falta');
        $esVirtual = $faltaId && str_starts_with((string)$faltaId, 'virtual_falta_');

        $eliminada = null;
        $nuevoDetalle = [];

        if ($esVirtual) {
            // Es una falta virtual generada en frontend (conteo numérico sin registro individual en JSON).
            // NO se debe tocar ni eliminar ningún elemento del arreglo $detalle existente.
            $nuevoDetalle = $detalle;
            $eliminada = [
                'fecha' => $fechaFalta ?: date('Y-m-d'),
                'motivo' => $request->input('motivo_anulacion') ?: 'Falta eliminada por Administrador',
                'estado' => 'pendiente',
                'justificada' => false,
            ];
        } else {
            // 1. Si viene faltaId y NO es virtual, buscar primero por ID exacto
            if ($faltaId) {
                foreach ($detalle as $item) {
                    if (isset($item['id']) && (string)$item['id'] === (string)$faltaId && $eliminada === null) {
                        $eliminada = $item;
                    } else {
                        $nuevoDetalle[] = $item;
                    }
                }
            } elseif ($fechaFalta) {
                // 2. Si no hay ID, buscar coincidencia por fecha exacta en el arreglo
                // Priorizar eliminar una falta no justificada de esa fecha
                $targetFechaLimpia = substr((string)$fechaFalta, 0, 10);
                $indexCoincidencia = null;
                foreach ($detalle as $idx => $item) {
                    $itemFecha = isset($item['fecha']) ? substr((string)$item['fecha'], 0, 10) : '';
                    if ($itemFecha === $targetFechaLimpia) {
                        $esJ = isset($item['estado']) && ($item['estado'] === 'justificada' || !empty($item['justificada']));
                        if (!$esJ) {
                            $indexCoincidencia = $idx;
                            break;
                        } elseif ($indexCoincidencia === null) {
                            $indexCoincidencia = $idx;
                        }
                    }
                }
                foreach ($detalle as $idx => $item) {
                    if ($idx === $indexCoincidencia && $eliminada === null) {
                        $eliminada = $item;
                    } else {
                        $nuevoDetalle[] = $item;
                    }
                }
            }

            // 3. Si no se encontró por ID ni fecha, pero faltaIndex es válido
            if ($eliminada === null && $faltaIndex !== null && isset($detalle[$faltaIndex])) {
                $eliminada = $detalle[$faltaIndex];
                unset($detalle[$faltaIndex]);
                $nuevoDetalle = array_values($detalle);
            }

            // 4. Si la falta no estaba explícita en el array
            if ($eliminada === null && $conductor->faltas > 0) {
                $eliminada = [
                    'fecha' => $fechaFalta ?: date('Y-m-d'),
                    'motivo' => 'Falta eliminada por ajuste manual'
                ];
                $nuevoDetalle = $detalle;
            }
        }

        $conductor->faltas_detalle = array_values($nuevoDetalle);

        $pendientesCount = 0;
        foreach ($nuevoDetalle as $item) {
            $esJust = (!empty($item['justificada'])) || (isset($item['estado']) && $item['estado'] === 'justificada');
            if (!$esJust && (!isset($item['estado']) || $item['estado'] !== 'retardo')) {
                $pendientesCount++;
            }
        }
        $conductor->faltas = $pendientesCount;

        // Reevaluar inhabilitación
        $conductor->limpiarMemoizedVentanaFaltas();
        $eval = $conductor->evaluarInhabilitacionFaltas(true);

        if (!$eval['inhabilitado']) {
            if ($conductor->estatus === 'inhabilitado') {
                $conductor->estatus = 'activo';
            }
            $estaAsignado = $this->verificarConductorAsignadoOperativa($conductor->tarjeton);
            if ($conductor->estado_servicio === 'falta' || is_null($conductor->estado_servicio) || $conductor->estado_servicio === 'disponible') {
                $conductor->estado_servicio = $estaAsignado ? 'en_servicio' : 'disponible';
            }
        }

        $conductor->save();

        $fechaFalta = $eliminada['fecha'] ?? ($request->input('fecha_falta') ?: 'Fecha no especificada');
        $motivoAnulacion = $request->input('motivo_anulacion') ?: 'Eliminación autorizada por Administrador';

        BitacoraConductorHelper::registrarAccion(
            $conductor->id,
            $conductor->tarjeton,
            $conductor->nombres . ' ' . $conductor->apellidos,
            'FALTA_ELIMINADA',
            "Falta del día {$fechaFalta} eliminada del expediente por Administrador. Motivo: {$motivoAnulacion}",
            $request
        );

        return response()->json([
            'status' => 'success',
            'message' => 'Falta eliminada correctamente del expediente del operador.',
            'conductor' => $conductor
        ], 200);
    }

    /**
     * Sirve el archivo justificante almacenado evitando problemas de permisos o 403 en Nginx/symlink.
     */
    public function servirJustificante($filename)
    {
        $filenameOnly = strtok($filename, '?');
        $safeFilename = urldecode(basename(trim($filenameOnly)));
        
        $diskPath = '';
        try {
            $diskPath = \Illuminate\Support\Facades\Storage::disk('public')->path('justificantes/' . $safeFilename);
        } catch (\Throwable $e) {
            $diskPath = '';
        }

        $candidatePaths = array_values(array_filter(array_unique([
            $diskPath,
            storage_path('app/public/justificantes/' . $safeFilename),
            storage_path('app/justificantes/' . $safeFilename),
            public_path('storage/justificantes/' . $safeFilename),
            public_path('justificantes/' . $safeFilename),
            storage_path('app/private/justificantes/' . $safeFilename),
        ])));

        $foundPath = null;
        foreach ($candidatePaths as $p) {
            if (file_exists($p) && is_file($p)) {
                $foundPath = $p;
                break;
            }
        }

        // Búsqueda escaneando directorios si no se encontró en rutas directas
        if (!$foundPath) {
            $folders = [
                storage_path('app/public/justificantes'),
                public_path('storage/justificantes'),
                storage_path('app/justificantes'),
                storage_path('app/private/justificantes'),
            ];

            foreach ($folders as $folder) {
                if (is_dir($folder)) {
                    $files = scandir($folder);
                    foreach ($files as $f) {
                        if ($f === '.' || $f === '..') continue;
                        if (strcasecmp($f, $safeFilename) === 0 || str_contains($f, $safeFilename) || str_contains($safeFilename, $f)) {
                            $foundPath = $folder . '/' . $f;
                            break 2;
                        }
                    }
                }
            }
        }

        if (!$foundPath) {
            $svg = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300" viewBox="0 0 600 300">
                <rect width="100%" height="100%" fill="#fff5f5" rx="16"/>
                <rect x="2" y="2" width="596" height="296" fill="none" stroke="#fca5a5" stroke-width="2" rx="14" stroke-dasharray="8,8"/>
                <path d="M300 65 L345 140 L255 140 Z" fill="#ef4444" />
                <text x="300" y="125" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#ffffff" text-anchor="middle">!</text>
                <text x="300" y="180" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="#991b1b" text-anchor="middle">Archivo No Encontrado en el Servidor</text>
                <text x="300" y="210" font-family="Arial, sans-serif" font-size="14" fill="#6b7280" text-anchor="middle">El comprobante (' . htmlspecialchars($safeFilename, ENT_QUOTES) . ') no existe en el almacenamiento.</text>
                <text x="300" y="240" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#dc2626" text-anchor="middle">Por favor vuelva a adjuntar la justificación desde el panel de faltas.</text>
            </svg>';

            return response($svg, 200, [
                'Content-Type' => 'image/svg+xml',
                'Cache-Control' => 'no-cache',
            ]);
        }

        $extension = strtolower(pathinfo($foundPath, PATHINFO_EXTENSION));
        $contentTypes = [
            'pdf' => 'application/pdf',
            'png' => 'image/png',
            'jpg' => 'image/jpeg',
            'jpeg' => 'image/jpeg',
            'webp' => 'image/webp',
        ];

        $contentType = $contentTypes[$extension] ?? (mime_content_type($foundPath) ?: 'application/octet-stream');

        return response()->file($foundPath, [
            'Content-Type' => $contentType,
            'Content-Disposition' => 'inline; filename="' . $safeFilename . '"',
            'Cache-Control' => 'public, max-age=86400',
        ]);
    }

    /**
     * Retorna el resumen mensual de asistencias e inasistencias por conductor para el módulo de Control de Personas Conductoras.
     */
    public function resumenInasistencias(Request $request)
    {
        $mesStr = $request->query('mes'); // Formato YYYY-MM
        if (!$mesStr || !preg_match('/^\d{4}-\d{2}$/', $mesStr)) {
            $mesStr = date('Y-m');
        }

        try {
            $startOfMonth = \Carbon\Carbon::parse($mesStr . '-01')->startOfMonth();
            $endOfMonth = \Carbon\Carbon::parse($mesStr . '-01')->endOfMonth();
        } catch (\Throwable $e) {
            $startOfMonth = \Carbon\Carbon::now()->startOfMonth();
            $endOfMonth = \Carbon\Carbon::now()->endOfMonth();
            $mesStr = \Carbon\Carbon::now()->format('Y-m');
        }

        $daysInMonth = $startOfMonth->daysInMonth;

        $nombresMeses = [
            '01' => 'ENERO', '02' => 'FEBRERO', '03' => 'MARZO', '04' => 'ABRIL',
            '05' => 'MAYO', '06' => 'JUNIO', '07' => 'JULIO', '08' => 'AGOSTO',
            '09' => 'SEPTIEMBRE', '10' => 'OCTUBRE', '11' => 'NOVIEMBRE', '12' => 'DICIEMBRE'
        ];
        $mesNum = $startOfMonth->format('m');
        $nombreMes = ($nombresMeses[$mesNum] ?? 'MES') . ' ' . $startOfMonth->format('Y');

        // Obtener lista de conductores
        $conductores = Conductor::where('estatus', '!=', 'baja')
            ->orWhereNull('estatus')
            ->get();

        // Si el mes incluye el día de hoy, sincronizar asistencias del día
        $todayStr = date('Y-m-d');
        if ($todayStr >= $startOfMonth->toDateString() && $todayStr <= $endOfMonth->toDateString()) {
            DespachoController::sincronizarAsistenciasHoy();
        }

        // Obtener historial operativo de asistencias validadas en el mes
        $historialMap = [];        // [tarjetonKey][YYYY-MM-DD] = true
        $nombreHistorialMap = [];  // [nombreTokens][YYYY-MM-DD] = true
        
        try {
            if (\Illuminate\Support\Facades\Schema::hasTable('historial_operativo')) {
                $registrosHistorial = DB::table('historial_operativo')
                    ->whereBetween('fecha_historial', [$startOfMonth->toDateString(), $endOfMonth->toDateString()])
                    ->where(function($q) {
                        $q->where(function($q2) {
                            $q2->whereNotNull('hora_real_salida_patio')
                               ->where('hora_real_salida_patio', '!=', '')
                               ->where('hora_real_salida_patio', '!=', '00:00:00')
                               ->where('hora_real_salida_patio', '!=', '00:00');
                        })->orWhere(function($q3) {
                            $q3->whereNotNull('hora_salida')
                               ->where('hora_salida', '!=', '')
                               ->where('hora_salida', '!=', '00:00:00')
                               ->where('hora_salida', '!=', '00:00');
                        })->orWhere(function($q4) {
                            $q4->whereNotNull('hora_salida_patio')
                               ->where('hora_salida_patio', '!=', '')
                               ->where('hora_salida_patio', '!=', '00:00:00')
                               ->where('hora_salida_patio', '!=', '00:00');
                        })->orWhereIn(DB::raw('LOWER(estatus)'), ['operacion', 'encierro', 'corrida_finalizada']);
                    })
                    ->select('fecha_historial', 'numero_tarjeton', 'relevo_tarjeton', 'nombre_conductor', 'relevo_conductor')
                    ->get();

                foreach ($registrosHistorial as $h) {
                    $fecha = $h->fecha_historial;

                    if (!empty($h->numero_tarjeton)) {
                        $candidatos = PlataformaController::obtenerCandidatosTarjeton($h->numero_tarjeton);
                        foreach ($candidatos as $cand) {
                            $historialMap[$cand][$fecha] = true;
                        }
                        $tarjNorm = (string)(int)preg_replace('/\D/', '', (string)$h->numero_tarjeton);
                        if ($tarjNorm !== '0') {
                            $historialMap[$tarjNorm][$fecha] = true;
                        }
                    }

                    if (!empty($h->relevo_tarjeton)) {
                        $candidatosRel = PlataformaController::obtenerCandidatosTarjeton($h->relevo_tarjeton);
                        foreach ($candidatosRel as $candRel) {
                            $historialMap[$candRel][$fecha] = true;
                        }
                        $tarjRelNorm = (string)(int)preg_replace('/\D/', '', (string)$h->relevo_tarjeton);
                        if ($tarjRelNorm !== '0') {
                            $historialMap[$tarjRelNorm][$fecha] = true;
                        }
                    }

                    if (!empty($h->nombre_conductor)) {
                        $tokens = DespachoController::tokenizarNombre($h->nombre_conductor);
                        if ($tokens) {
                            $nombreHistorialMap[$tokens][$fecha] = true;
                        }
                    }

                    if (!empty($h->relevo_conductor)) {
                        $tokensRel = DespachoController::tokenizarNombre($h->relevo_conductor);
                        if ($tokensRel) {
                            $nombreHistorialMap[$tokensRel][$fecha] = true;
                        }
                    }
                }
            }
        } catch (\Throwable $e) {
            \Log::error('Error consultando historial_operativo para resumen: ' . $e->getMessage());
        }

        // Consultar informacion_operativa si el mes incluye el día de hoy
        if ($todayStr >= $startOfMonth->toDateString() && $todayStr <= $endOfMonth->toDateString()) {
            try {
                if (\Illuminate\Support\Facades\Schema::hasTable('informacion_operativa')) {
                    $hoyOps = DB::table('informacion_operativa')
                        ->where(function($q) {
                            $q->whereNotNull('hora_real_salida_patio')
                               ->where('hora_real_salida_patio', '!=', '')
                               ->where('hora_real_salida_patio', '!=', '00:00:00')
                               ->where('hora_real_salida_patio', '!=', '00:00');
                        })
                        ->orWhere(function($q) {
                            $q->where(DB::raw('LOWER(estatus)'), 'operacion')
                               ->where(function($q2) {
                                   $q2->whereNotNull('hora_salida_patio')
                                      ->orWhereNotNull('hora_salida');
                               });
                        })
                        ->select('numero_tarjeton', 'relevo_tarjeton', 'nombre_conductor', 'relevo_conductor')
                        ->get();

                    foreach ($hoyOps as $op) {
                        if (!empty($op->numero_tarjeton)) {
                            $candidatos = PlataformaController::obtenerCandidatosTarjeton($op->numero_tarjeton);
                            foreach ($candidatos as $cand) {
                                $historialMap[$cand][$todayStr] = true;
                            }
                            $tarjNorm = (string)(int)preg_replace('/\D/', '', (string)$op->numero_tarjeton);
                            if ($tarjNorm !== '0') {
                                $historialMap[$tarjNorm][$todayStr] = true;
                            }
                        }

                        if (!empty($op->relevo_tarjeton)) {
                            $candidatosRel = PlataformaController::obtenerCandidatosTarjeton($op->relevo_tarjeton);
                            foreach ($candidatosRel as $candRel) {
                                $historialMap[$candRel][$todayStr] = true;
                            }
                            $tarjRelNorm = (string)(int)preg_replace('/\D/', '', (string)$op->relevo_tarjeton);
                            if ($tarjRelNorm !== '0') {
                                $historialMap[$tarjRelNorm][$todayStr] = true;
                            }
                        }

                        if (!empty($op->nombre_conductor)) {
                            $tokens = DespachoController::tokenizarNombre($op->nombre_conductor);
                            if ($tokens) {
                                $nombreHistorialMap[$tokens][$todayStr] = true;
                            }
                        }

                        if (!empty($op->relevo_conductor)) {
                            $tokensRel = DespachoController::tokenizarNombre($op->relevo_conductor);
                            if ($tokensRel) {
                                $nombreHistorialMap[$tokensRel][$todayStr] = true;
                            }
                        }
                    }
                }
            } catch (\Throwable $e) {
                \Log::error('Error consultando informacion_operativa para resumen: ' . $e->getMessage());
            }
        }

        // Procesar matriz por conductor
        $resultado = [];

        foreach ($conductores as $c) {
            $tarjetonRaw = trim((string)($c->tarjeton ?? ''));
            $candidatosCond = PlataformaController::obtenerCandidatosTarjeton($tarjetonRaw);
            $tarjetonNum = (string)(int)preg_replace('/\D/', '', $tarjetonRaw);
            $nombreTokensCond = DespachoController::tokenizarNombre(($c->nombres ?? '') . ' ' . ($c->apellidos ?? ''));

            // Parsear JSONs del conductor
            $parseArray = function ($json) {
                if (empty($json)) return [];
                if (is_array($json)) return $json;
                if (is_string($json)) {
                    $d = json_decode($json, true);
                    return is_array($d) ? $d : [];
                }
                return [];
            };

            // Asistencias explícitas / manuales
            $asistenciasFechasMap = [];
            foreach ($parseArray($c->asistencias_detalle) as $a) {
                $aFecha = $a['fecha'] ?? null;
                if ($aFecha && $aFecha !== 'Fecha sin registrar') {
                    $asistenciasFechasMap[substr((string)$aFecha, 0, 10)] = true;
                }
            }

            // Permutas (AP -> Asistencia, DP -> Descanso)
            $permutasAPMap = [];
            $permutasDPMap = [];
            foreach ($parseArray($c->permutas_detalle) as $p) {
                $pFecha = $p['fecha'] ?? null;
                if ($pFecha) {
                    $pDate = substr((string)$pFecha, 0, 10);
                    $pTipo = strtoupper((string)($p['tipo'] ?? ''));
                    if ($pTipo === 'AP') {
                        $permutasAPMap[$pDate] = true;
                    } elseif ($pTipo === 'DP') {
                        $permutasDPMap[$pDate] = true;
                    }
                }
            }

            // Faltas del conductor (excluyendo retardos)
            $faltasFechasMap = [];
            foreach ($parseArray($c->faltas_detalle) as $f) {
                $fFecha = $f['fecha'] ?? null;
                $fEstado = $f['estado'] ?? 'pendiente';
                if ($fEstado === 'retardo') continue;
                if ($fFecha && $fFecha !== 'Fecha sin registrar') {
                    $faltasFechasMap[substr((string)$fFecha, 0, 10)] = true;
                }
            }

            // Descansos
            $descansosFechasMap = [];
            foreach ($parseArray($c->descansos_detalle) as $d) {
                $dFecha = $d['fecha'] ?? null;
                if ($dFecha) $descansosFechasMap[substr((string)$dFecha, 0, 10)] = true;
            }

            // Vacaciones
            $vacacionesFechasMap = [];
            foreach ($parseArray($c->vacaciones_detalle) as $v) {
                $vFecha = $v['fecha'] ?? null;
                if ($vFecha) $vacacionesFechasMap[substr((string)$vFecha, 0, 10)] = true;
            }

            // Incapacidades
            $incapacidadesFechasMap = [];
            foreach ($parseArray($c->incapacidades_detalle) as $inc) {
                $incFecha = $inc['fecha'] ?? null;
                if ($incFecha) $incapacidadesFechasMap[substr((string)$incFecha, 0, 10)] = true;
            }

            // Si el estado de servicio es 'falta' y hoy cae en el mes
            if ($c->estado_servicio === 'falta' && $todayStr >= $startOfMonth->toDateString() && $todayStr <= $endOfMonth->toDateString()) {
                $faltasFechasMap[$todayStr] = true;
            }

            $diasMatriz = [];
            $countA = 0;
            $countD = 0;
            $countV = 0;
            $countI = 0;
            $countF = 0;

            for ($day = 1; $day <= $daysInMonth; $day++) {
                $dayKey = sprintf('%02d', $day);
                $dateStr = $startOfMonth->copy()->day($day)->format('Y-m-d');

                $codigo = null;

                $tieneAsistencia = isset($asistenciasFechasMap[$dateStr]) || isset($permutasAPMap[$dateStr]);
                if (!$tieneAsistencia) {
                    foreach ($candidatosCond as $cand) {
                        if (isset($historialMap[$cand][$dateStr])) {
                            $tieneAsistencia = true;
                            break;
                        }
                    }
                }
                if (!$tieneAsistencia && $tarjetonNum !== '0' && isset($historialMap[$tarjetonNum][$dateStr])) {
                    $tieneAsistencia = true;
                }
                if (!$tieneAsistencia && $nombreTokensCond && isset($nombreHistorialMap[$nombreTokensCond][$dateStr])) {
                    $tieneAsistencia = true;
                }
                if (!$tieneAsistencia && $dateStr === $todayStr && $c->estado_servicio === 'en_servicio') {
                    $tieneAsistencia = true;
                }

                if (isset($permutasDPMap[$dateStr])) {
                    $codigo = 'D';
                    $countD++;
                } elseif ($tieneAsistencia) {
                    $codigo = 'A';
                    $countA++;
                } elseif (isset($faltasFechasMap[$dateStr])) {
                    $codigo = 'F';
                    $countF++;
                } elseif (isset($incapacidadesFechasMap[$dateStr])) {
                    $codigo = 'I';
                    $countI++;
                } elseif (isset($vacacionesFechasMap[$dateStr])) {
                    $codigo = 'V';
                    $countV++;
                } elseif (isset($descansosFechasMap[$dateStr])) {
                    $codigo = 'D';
                    $countD++;
                }

                $diasMatriz[$dayKey] = $codigo;
            }

            $resultado[] = [
                'id' => $c->id,
                'tarjeton' => $c->tarjeton,
                'nombre' => $c->nombre,
                'resumen' => [
                    'A' => $countA,
                    'D' => $countD,
                    'V' => $countV,
                    'I' => $countI,
                    'F' => $countF,
                ],
                'dias' => $diasMatriz,
            ];
        }

        // Ordenar por número numérico de tarjetón
        usort($resultado, function ($a, $b) {
            $numA = (int)preg_replace('/\D/', '', $a['tarjeton'] ?? '');
            $numB = (int)preg_replace('/\D/', '', $b['tarjeton'] ?? '');
            return $numA <=> $numB;
        });

        return response()->json([
            'mes' => $mesStr,
            'nombre_mes' => $nombreMes,
            'dias_mes' => $daysInMonth,
            'conductores' => $resultado,
        ]);
    }

    private function normalizarTexto($str)
    {
        if (empty($str)) return '';
        $str = mb_strtoupper(trim($str), 'UTF-8');
        $unwantedArray = [
            'Á'=>'A', 'É'=>'E', 'Í'=>'I', 'Ó'=>'O', 'Ú'=>'U', 'Ü'=>'U', 'Ñ'=>'N'
        ];
        $str = strtr($str, $unwantedArray);
        return preg_replace('/\s+/', ' ', $str);
    }

    /**
     * Normaliza cualquier cadena de fecha (YYYY-MM-DD, DD/MM/YYYY, ISO) al formato YYYY-MM-DD.
     */
    private function normalizarFechaEvento($rawFecha): ?string
    {
        if (empty($rawFecha) || $rawFecha === 'Fecha sin registrar') {
            return null;
        }
        $str = trim((string)$rawFecha);
        if (preg_match('/^(\d{4})-(\d{2})-(\d{2})/', $str, $m)) {
            return "{$m[1]}-{$m[2]}-{$m[3]}";
        }
        if (preg_match('/^(\d{2})\/(\d{2})\/(\d{4})/', $str, $m)) {
            return "{$m[3]}-{$m[2]}-{$m[1]}";
        }
        try {
            return Carbon::parse($str)->format('Y-m-d');
        } catch (\Throwable $e) {
            return null;
        }
    }

    /**
     * Obtiene el historial operativo y administrativo completo de un conductor en un rango de fechas.
     */
    public function getHistorialCompleto(Request $request, $id)
    {
        try {
            $this->ensureColumnsExist();

            // 1. Buscar conductor de forma segura en PostgreSQL por ID primario o por candidatos de Tarjetón
            $conductor = is_numeric($id) ? Conductor::find((int)$id) : null;
            if (!$conductor) {
                $candidatosBusqueda = PlataformaController::obtenerCandidatosTarjeton((string)$id);
                if (!empty($candidatosBusqueda)) {
                    $conductor = Conductor::whereIn('tarjeton', $candidatosBusqueda)->first();
                } else {
                    $conductor = Conductor::where('tarjeton', (string)$id)->first();
                }
            }

            if (!$conductor) {
                return response()->json(['error' => 'Persona conductora no encontrada'], 404);
            }

            // 2. Rango de fechas (el "desde" no puede superar el día actual)
            $hoyActual = Carbon::today('America/Mexico_City')->startOfDay();
            $desdeParam = $request->query('desde');
            $hastaParam = $request->query('hasta');

            if ($desdeParam) {
                $desde = Carbon::parse($desdeParam)->startOfDay();
                if ($desde->gt($hoyActual)) {
                    $desde = $hoyActual->copy();
                }
            } else {
                $desde = $hoyActual->copy()->subDays(30)->startOfDay();
            }

            if ($hastaParam) {
                $hasta = Carbon::parse($hastaParam)->endOfDay();
            } else {
                $hasta = Carbon::today('America/Mexico_City')->endOfDay();
            }

            if ($desde->gt($hasta)) {
                $hasta = $desde->copy()->endOfDay();
            }

            $desdeStr = $desde->toDateString();
            $hastaStr = $hasta->toDateString();
            $hoyStr = Carbon::today('America/Mexico_City')->toDateString();

            // Si hoy cae en el periodo, sincronizar asistencias activas de hoy
            if ($hoyStr >= $desdeStr && $hoyStr <= $hastaStr) {
                try {
                    DespachoController::sincronizarAsistenciasHoy();
                    $conductor = $conductor->fresh() ?: $conductor;
                } catch (\Throwable $e) {
                    // Silencioso
                }
            }

            $period = CarbonPeriod::create($desdeStr, $hastaStr);
            $fechasPeriodo = [];
            foreach ($period as $date) {
                $fechasPeriodo[] = $date->format('Y-m-d');
            }

            $tarjetonRaw = trim((string)($conductor->tarjeton ?? ''));
            $candidatosTarjeton = PlataformaController::obtenerCandidatosTarjeton($tarjetonRaw);
            $candidatosTarjetonMap = array_fill_keys($candidatosTarjeton, true);
            $tarjetonNum = (string)(int)preg_replace('/\D/', '', $tarjetonRaw);
            $nombreNorm = $this->normalizarTexto(($conductor->nombres ?? '') . ' ' . ($conductor->apellidos ?? ''));
            $nombreNormInv = $this->normalizarTexto(($conductor->apellidos ?? '') . ' ' . ($conductor->nombres ?? ''));
            $tokensCond = DespachoController::tokenizarNombre(($conductor->nombres ?? '') . ' ' . ($conductor->apellidos ?? ''));

            $coincideConductor = function ($tarjRegistro, $nombreRegistro) use ($tarjetonRaw, $candidatosTarjetonMap, $tarjetonNum, $nombreNorm, $nombreNormInv, $tokensCond) {
                $tReg = trim((string)($tarjRegistro ?? ''));
                if ($tReg !== '') {
                    if ($tarjetonRaw !== '' && $tReg === $tarjetonRaw) return true;
                    if (isset($candidatosTarjetonMap[$tReg])) return true;
                    $tRegNum = (string)(int)preg_replace('/\D/', '', $tReg);
                    if ($tarjetonNum !== '0' && $tarjetonNum !== '' && $tRegNum === $tarjetonNum) return true;
                }
                $nReg = trim((string)($nombreRegistro ?? ''));
                if ($nReg !== '' && !in_array(strtolower($nReg), ['sin conductor', 'seleccione', 's/c', 'null', 'falta de unidad'])) {
                    $nRegTokens = DespachoController::tokenizarNombre($nReg);
                    if ($tokensCond !== '' && $nRegTokens === $tokensCond) return true;
                    $nRegNorm = $this->normalizarTexto($nReg);
                    if ($nombreNorm !== '' && strlen($nombreNorm) >= 5 && str_contains($nRegNorm, $nombreNorm)) return true;
                    if ($nombreNormInv !== '' && strlen($nombreNormInv) >= 5 && str_contains($nRegNorm, $nombreNormInv)) return true;
                }
                return false;
            };

            $eventos = [];

            // 3. Obtener Asistencias de Despacho (historial_operativo)
            if (Schema::hasTable('historial_operativo')) {
                try {
                    $historialQuery = DB::table('historial_operativo')
                        ->leftJoin('unidades', 'historial_operativo.unidad_id', '=', 'unidades.id')
                        ->leftJoin('transportes', 'unidades.transporte_id', '=', 'transportes.id')
                        ->whereBetween('historial_operativo.fecha_historial', [$desdeStr, $hastaStr])
                        ->select(
                            'historial_operativo.*',
                            'unidades.numero_eco as unidad_economico',
                            DB::raw("COALESCE(unidades.tipo, transportes.nombre, historial_operativo.tipo, 'Autobús') as unidad_tipo")
                        );

                    $registrosHistorial = $historialQuery->get();
                    $despachosPorDiaUnidad = [];

                    foreach ($registrosHistorial as $h) {
                        $fechaH = $this->normalizarFechaEvento($h->fecha_historial);
                        if (!$fechaH) continue;

                        $estatusH = strtolower(trim((string)($h->estatus ?? '')));
                        // Ignorar registros donde la unidad estuvo en mantenimiento/taller y no tuvo hora de salida
                        $horaReal = trim((string)($h->hora_real_salida_patio ?? ''));
                        $horaSalRaw = trim((string)($h->hora_salida ?? ($h->hora_salida_patio ?? '')));
                        $tuvoSalida = ($horaReal !== '' && $horaReal !== '00:00:00' && $horaReal !== '00:00') ||
                                      ($horaSalRaw !== '' && $horaSalRaw !== '00:00:00' && $horaSalRaw !== '00:00');
                        if (in_array($estatusH, ['mantenimiento', 'taller']) && !$tuvoSalida) {
                            continue;
                        }

                        $esTitular = $coincideConductor($h->numero_tarjeton ?? null, $h->nombre_conductor ?? null);
                        $esRelevo = !$esTitular && $coincideConductor($h->relevo_tarjeton ?? null, $h->relevo_conductor ?? null);

                        if ($esTitular || $esRelevo) {
                            $eco = $h->unidad_economico ?? 'S/N';
                            $tipoTrans = $h->unidad_tipo ?? $h->tipo ?? 'Autobús';
                            $ruta = $h->ruta ?: 'Ruta asignada';
                            $horaSalEfectiva = $horaReal ?: ($horaSalRaw ?: ($h->hora_programada ?? 'En horario'));
                            $subtipo = $esRelevo ? 'RELEVO' : 'DESPACHO_REGULAR';
                            $titulo = $esRelevo ? "Asistencia en Relevo (Unidad {$eco})" : "Asistencia en Despacho (Unidad {$eco})";
                            $detalles = "Ruta: {$ruta} | Salida: {$horaSalEfectiva}";
                            if (!empty($h->momento)) $detalles .= " | Momento: {$h->momento}";
                            if (!empty($h->observaciones)) $detalles .= " | Obs: {$h->observaciones}";

                            $dedupKey = "{$fechaH}_{$eco}_{$subtipo}";
                            $esPreferente = $tuvoSalida || strtoupper((string)($h->momento ?? '')) !== 'INICIO';

                            if (!isset($despachosPorDiaUnidad[$dedupKey]) || $esPreferente) {
                                $despachosPorDiaUnidad[$dedupKey] = [
                                    'id' => 'despacho_' . $h->id,
                                    'fecha' => $fechaH,
                                    'created_at' => $h->fecha_registro ?? $h->created_at ?? ($fechaH . ' 06:00:00'),
                                    'tipo' => 'ASISTENCIA',
                                    'subtipo' => $subtipo,
                                    'titulo' => $titulo,
                                    'descripcion' => "Servicio de transporte despachado en Ruta {$ruta} ({$tipoTrans})",
                                    'detalles' => $detalles,
                                    'origen' => 'Despacho Operativo',
                                    'usuario' => 'Despacho',
                                    'badge_color' => '#15803d',
                                    'badge_bg' => '#dcfce7',
                                    'icono' => 'bus',
                                    'meta' => [
                                        'unidad' => $eco,
                                        'tipo_transporte' => $tipoTrans,
                                        'ruta' => $ruta,
                                        'hora_salida' => $horaSalEfectiva,
                                        'hora_programada' => $h->hora_programada ?? null,
                                        'es_relevo' => $esRelevo,
                                        'observaciones' => $h->observaciones ?? null
                                    ]
                                ];
                            }
                        }
                    }

                    foreach ($despachosPorDiaUnidad as $evDespacho) {
                        $eventos[] = $evDespacho;
                    }
                } catch (\Throwable $e) {
                    \Log::error('Error consultando historial_operativo en historial conductor: ' . $e->getMessage());
                }
            }

            // 4. Asistencia hoy en informacion_operativa
            if ($hoyStr >= $desdeStr && $hoyStr <= $hastaStr && Schema::hasTable('informacion_operativa')) {
                try {
                    $hoyOps = DB::table('informacion_operativa')
                        ->leftJoin('unidades', 'informacion_operativa.unidad_id', '=', 'unidades.id')
                        ->leftJoin('transportes', 'unidades.transporte_id', '=', 'transportes.id')
                        ->select(
                            'informacion_operativa.*',
                            'unidades.numero_eco as unidad_economico',
                            DB::raw("COALESCE(unidades.tipo, transportes.nombre, informacion_operativa.tipo, 'Autobús') as unidad_tipo")
                        )
                        ->get();

                    foreach ($hoyOps as $op) {
                        $estatusOp = strtolower(trim((string)($op->estatus ?? '')));
                        if (in_array($estatusOp, ['mantenimiento', 'taller'])) {
                            continue;
                        }

                        $esTitular = $coincideConductor($op->numero_tarjeton ?? null, $op->nombre_conductor ?? null);
                        $esRelevo = !$esTitular && $coincideConductor($op->relevo_tarjeton ?? null, $op->relevo_conductor ?? null);

                        if ($esTitular || $esRelevo) {
                            $eco = $op->unidad_economico ?? 'S/N';
                            $tipoTrans = $op->unidad_tipo ?? 'Autobús';
                            $ruta = $op->ruta ?: 'Ruta activa hoy';
                            $horaSalHoy = $op->hora_real_salida_patio ?? ($op->hora_salida_patio ?? ($op->hora_salida ?? null));

                            // Solo agregar si no fue agregado previamente para hoy y esta unidad
                            $yaExiste = collect($eventos)->contains(fn($ev) => $ev['fecha'] === $hoyStr && $ev['tipo'] === 'ASISTENCIA' && ($ev['meta']['unidad'] ?? '') === $eco);

                            if (!$yaExiste) {
                                $eventos[] = [
                                    'id' => 'hoy_despacho_' . $op->id,
                                    'fecha' => $hoyStr,
                                    'created_at' => Carbon::now('America/Mexico_City')->toDateTimeString(),
                                    'tipo' => 'ASISTENCIA',
                                    'subtipo' => $esRelevo ? 'RELEVO_HOY' : 'DESPACHO_HOY',
                                    'titulo' => $esRelevo ? "Asistencia en Relevo Hoy (Unidad {$eco})" : "Asistencia Activa Hoy (Unidad {$eco})",
                                    'descripcion' => "Asignación activa en Despacho en Ruta {$ruta} ({$tipoTrans})",
                                    'detalles' => "Ruta: {$ruta}" . ($horaSalHoy ? " | Salida: {$horaSalHoy}" : '') . " | Estado: Activo en servicio",
                                    'origen' => 'Despacho en Vivo',
                                    'usuario' => 'Despacho',
                                    'badge_color' => '#15803d',
                                    'badge_bg' => '#dcfce7',
                                    'icono' => 'bus',
                                    'meta' => [
                                        'unidad' => $eco,
                                        'tipo_transporte' => $tipoTrans,
                                        'ruta' => $ruta,
                                        'hora_salida' => $horaSalHoy,
                                        'es_relevo' => $esRelevo
                                    ]
                                ];
                            }
                        }
                    }
                } catch (\Throwable $e) {
                    \Log::error('Error consultando informacion_operativa en historial conductor: ' . $e->getMessage());
                }
            }

            // 5. Parsear JSONs del Conductor
            $parseArray = function ($json) {
                if (empty($json)) return [];
                if (is_array($json)) return $json;
                if (is_string($json)) {
                    $d = json_decode($json, true);
                    return is_array($d) ? $d : [];
                }
                return [];
            };

            $faltasDetalle = $parseArray($conductor->faltas_detalle);
            $retardosDetalle = $parseArray($conductor->retardos_detalle);
            $permutasDetalle = array_merge($parseArray($conductor->permutas_detalle), $parseArray($conductor->detalle_permutas ?? null));
            $permisosDetalle = array_merge($parseArray($conductor->permisos_detalle), $parseArray($conductor->detalle_permisos ?? null));
            $descansosDetalle = $parseArray($conductor->descansos_detalle);
            $vacacionesDetalle = $parseArray($conductor->vacaciones_detalle);
            $incapacidadesDetalle = $parseArray($conductor->incapacidades_detalle);
            $amonestacionesDetalle = $parseArray($conductor->amonestaciones_detalle);
            $accidentesDetalle = array_merge($parseArray($conductor->accidentes_siniestros_detalle), $parseArray($conductor->detalle_accidentes ?? null));
            $reconocimientosDetalle = $parseArray($conductor->reconocimientos_detalle);
            $asistenciasDetalle = $parseArray($conductor->asistencias_detalle);

            // A0. Asistencias registradas en Despacho / asistencias_detalle
            foreach ($asistenciasDetalle as $idx => $as) {
                if (!is_array($as)) continue;
                $asFechaStr = $this->normalizarFechaEvento($as['fecha'] ?? null);
                if (!$asFechaStr || $asFechaStr < $desdeStr || $asFechaStr > $hastaStr) continue;

                $yaExiste = collect($eventos)->contains(fn($ev) => $ev['fecha'] === $asFechaStr && $ev['tipo'] === 'ASISTENCIA');
                if (!$yaExiste) {
                    $eco = $as['unidad'] ?? ($as['numero_eco'] ?? 'S/N');
                    $ruta = $as['ruta'] ?? 'Ruta despachada';
                    $esRelevo = !empty($as['es_relevo']);
                    $horaSal = $as['hora_salida'] ?? null;
                    $titulo = ($eco && $eco !== 'S/N')
                        ? ($esRelevo ? "Asistencia en Relevo (Unidad {$eco})" : "Asistencia en Despacho (Unidad {$eco})")
                        : "Asistencia Registrada";
                    $detalles = ($eco && $eco !== 'S/N' ? "Unidad: {$eco} | " : '') . "Ruta: {$ruta}" . ($horaSal ? " | Salida: {$horaSal}" : '');

                    $eventos[] = [
                        'id' => $as['id'] ?? ('asistencia_det_' . $idx),
                        'fecha' => $asFechaStr,
                        'created_at' => $as['created_at'] ?? ($asFechaStr . ' 06:00:00'),
                        'tipo' => 'ASISTENCIA',
                        'subtipo' => $esRelevo ? 'RELEVO' : 'DESPACHO_REGULAR',
                        'titulo' => $titulo,
                        'descripcion' => $as['motivo'] ?? "Servicio despachado en Ruta {$ruta}",
                        'detalles' => $detalles,
                        'origen' => 'Despacho / Itinerario',
                        'usuario' => $as['usuario'] ?? 'Despacho',
                        'badge_color' => '#15803d',
                        'badge_bg' => '#dcfce7',
                        'icono' => 'bus',
                        'meta' => $as
                    ];
                }
            }

            // A. Faltas y Faltas Justificadas
            foreach ($faltasDetalle as $idx => $f) {
                if (!is_array($f)) continue;
                $fFechaStr = $this->normalizarFechaEvento($f['fecha'] ?? null);
                if (!$fFechaStr || $fFechaStr < $desdeStr || $fFechaStr > $hastaStr) continue;

                $esRetardo = (isset($f['estado']) && $f['estado'] === 'retardo');
                $esJustificada = (isset($f['estado']) && $f['estado'] === 'justificada') || !empty($f['justificada']);

                if ($esRetardo) {
                    $eventos[] = [
                        'id' => $f['id'] ?? ('ret_falta_' . $idx),
                        'fecha' => $fFechaStr,
                        'created_at' => $f['fecha_registro'] ?? ($fFechaStr . ' 08:00:00'),
                        'tipo' => 'RETARDO',
                        'subtipo' => 'RETARDO',
                        'titulo' => 'Retardo Registrado',
                        'descripcion' => $f['motivo'] ?? 'Llegada tarde a turno operativo',
                        'detalles' => $f['observaciones_justificacion'] ?? 'Incidencia de retardo registrada',
                        'origen' => 'Control de Operadores',
                        'usuario' => $f['usuario'] ?? 'Administrador',
                        'badge_color' => '#a16207',
                        'badge_bg' => '#fef9c3',
                        'icono' => 'clock',
                        'meta' => $f
                    ];
                } elseif ($esJustificada) {
                    $motivoJust = $f['observaciones_justificacion'] ?? ($f['motivo_justificacion'] ?? ($f['justificante_nombre'] ?? ($f['justificante'] ?? 'Justificante presentado y autorizado')));
                    $fechaJust = $f['justificante_fecha'] ?? ($f['fecha_justificacion'] ?? null);
                    $eventos[] = [
                        'id' => $f['id'] ?? ('falta_j_' . $idx),
                        'fecha' => $fFechaStr,
                        'created_at' => $fechaJust ?: ($f['fecha_registro'] ?? ($fFechaStr . ' 08:00:00')),
                        'tipo' => 'FALTA_JUSTIFICADA',
                        'subtipo' => 'JUSTIFICADA',
                        'titulo' => 'Falta Justificada',
                        'descripcion' => $f['motivo'] ?? 'Inasistencia con justificación autorizada',
                        'detalles' => "Justificante: {$motivoJust}" . (!empty($fechaJust) ? " (Justificada el: {$fechaJust})" : ''),
                        'origen' => 'Control de Operadores',
                        'usuario' => $f['usuario_justifico'] ?? ($f['usuario'] ?? 'Administrador'),
                        'badge_color' => '#047857',
                        'badge_bg' => '#d1fae5',
                        'icono' => 'check-circle',
                        'meta' => $f
                    ];
                } else {
                    $eventos[] = [
                        'id' => $f['id'] ?? ('falta_' . $idx),
                        'fecha' => $fFechaStr,
                        'created_at' => $f['fecha_registro'] ?? ($fFechaStr . ' 08:00:00'),
                        'tipo' => 'FALTA',
                        'subtipo' => 'INJUSTIFICADA',
                        'titulo' => 'Falta Injustificada',
                        'descripcion' => $f['motivo'] ?? 'Inasistencia injustificada en turno',
                        'detalles' => 'Falta no amparada por justificante médico ni permiso',
                        'origen' => 'Control de Operadores',
                        'usuario' => $f['usuario'] ?? 'Administrador',
                        'badge_color' => '#b91c1c',
                        'badge_bg' => '#fee2e2',
                        'icono' => 'alert-triangle',
                        'meta' => $f
                    ];
                }
            }

            // B. Retardos adicionales de retardos_detalle
            foreach ($retardosDetalle as $idx => $r) {
                if (!is_array($r)) continue;
                $rFechaStr = $this->normalizarFechaEvento($r['fecha'] ?? null);
                if (!$rFechaStr || $rFechaStr < $desdeStr || $rFechaStr > $hastaStr) continue;

                $rId = $r['id'] ?? null;
                $yaExiste = collect($eventos)->contains(fn($ev) => $ev['tipo'] === 'RETARDO' && ($ev['id'] === $rId || $ev['fecha'] === $rFechaStr));

                if (!$yaExiste) {
                    $eventos[] = [
                        'id' => $rId ?: ('retardo_' . $idx),
                        'fecha' => $rFechaStr,
                        'created_at' => $r['fecha_registro'] ?? ($rFechaStr . ' 08:00:00'),
                        'tipo' => 'RETARDO',
                        'subtipo' => 'RETARDO',
                        'titulo' => 'Retardo Registrado',
                        'descripcion' => $r['motivo'] ?? 'Retardo registrado en sistema',
                        'detalles' => 'Incidencia de retardo en turno',
                        'origen' => 'Control de Operadores',
                        'usuario' => $r['usuario'] ?? 'Administrador',
                        'badge_color' => '#a16207',
                        'badge_bg' => '#fef9c3',
                        'icono' => 'clock',
                        'meta' => $r
                    ];
                }
            }

            // C. Permutas
            foreach ($permutasDetalle as $idx => $p) {
                if (!is_array($p)) continue;
                $pFechaStr = $this->normalizarFechaEvento($p['fecha'] ?? null);
                if (!$pFechaStr || $pFechaStr < $desdeStr || $pFechaStr > $hastaStr) continue;

                $tipoP = $p['tipo'] ?? 'PERMUTA';
                $esAP = ($tipoP === 'AP');
                $esDP = ($tipoP === 'DP');

                $relNombre = $p['conductor_relacionado_nombre'] ?? '';
                $relTarjeton = $p['conductor_relacionado_tarjeton'] ?? '';
                $relTexto = ($relNombre || $relTarjeton) ? "Intercambio con [{$relTarjeton}] {$relNombre}" : '';

                $eventos[] = [
                    'id' => $p['id'] ?? ('permuta_' . $idx),
                    'fecha' => $pFechaStr,
                    'created_at' => $p['fecha_registro'] ?? ($pFechaStr . ' 08:00:00'),
                    'tipo' => $esAP ? 'PERMUTA_AP' : ($esDP ? 'PERMUTA_DP' : 'PERMUTA'),
                    'subtipo' => $tipoP,
                    'titulo' => $esAP ? 'Permuta: Asistencia Cubierta (AP)' : ($esDP ? 'Permuta: Descanso Autorizado (DP)' : 'Permuta de Turno'),
                    'descripcion' => $p['motivo'] ?? 'Permuta acordada entre conductores',
                    'detalles' => $relTexto ? "{$relTexto} | Motivo: " . ($p['motivo'] ?? 'S/N') : ($p['motivo'] ?? 'Permuta registrada'),
                    'origen' => 'Itinerario / Programación',
                    'usuario' => $p['usuario'] ?? 'Administrador',
                    'badge_color' => $esAP ? '#3730a3' : '#6d28d9',
                    'badge_bg' => $esAP ? '#e0e7ff' : '#ede9fe',
                    'icono' => 'repeat',
                    'meta' => $p
                ];
            }

            // D. Permisos
            foreach ($permisosDetalle as $idx => $pm) {
                if (!is_array($pm)) continue;
                $pmFechaStr = $this->normalizarFechaEvento($pm['fecha'] ?? ($pm['desde'] ?? null));
                if (!$pmFechaStr || $pmFechaStr < $desdeStr || $pmFechaStr > $hastaStr) continue;

                $eventos[] = [
                    'id' => $pm['id'] ?? ('permiso_' . $idx),
                    'fecha' => $pmFechaStr,
                    'created_at' => $pm['fecha_registro'] ?? ($pmFechaStr . ' 08:00:00'),
                    'tipo' => 'PERMISO',
                    'subtipo' => $pm['tipo'] ?? 'ECONOMICO',
                    'titulo' => 'Permiso Autorizado',
                    'descripcion' => $pm['motivo'] ?? 'Permiso laboral con goce/sin goce autorizado',
                    'detalles' => (!empty($pm['dias']) ? "Duración: {$pm['dias']} día(s) | " : '') . "Motivo: " . ($pm['motivo'] ?? 'Permiso concedido'),
                    'origen' => 'Control de Operadores',
                    'usuario' => $pm['usuario'] ?? 'Administrador',
                    'badge_color' => '#0284c7',
                    'badge_bg' => '#e0f2fe',
                    'icono' => 'calendar-check',
                    'meta' => $pm
                ];
            }

            // E. Descansos
            foreach ($descansosDetalle as $idx => $d) {
                if (!is_array($d)) continue;
                $dFechaStr = $this->normalizarFechaEvento($d['fecha'] ?? null);
                if (!$dFechaStr || $dFechaStr < $desdeStr || $dFechaStr > $hastaStr) continue;

                $eventos[] = [
                    'id' => $d['id'] ?? ('descanso_' . $idx),
                    'fecha' => $dFechaStr,
                    'created_at' => $d['fecha_registro'] ?? ($dFechaStr . ' 08:00:00'),
                    'tipo' => 'DESCANSO',
                    'subtipo' => 'PROGRAMADO',
                    'titulo' => 'Descanso Programado',
                    'descripcion' => $d['motivo'] ?? 'Día de descanso semanal',
                    'detalles' => 'Descanso establecido en itinerario/programación',
                    'origen' => 'Itinerario / Programación',
                    'usuario' => $d['usuario'] ?? 'Sistema',
                    'badge_color' => '#9a3412',
                    'badge_bg' => '#fed7aa',
                    'icono' => 'coffee',
                    'meta' => $d
                ];
            }

            // F. Vacaciones
            foreach ($vacacionesDetalle as $idx => $v) {
                if (!is_array($v)) continue;
                $vFechaStr = $this->normalizarFechaEvento($v['fecha'] ?? null);
                if (!$vFechaStr || $vFechaStr < $desdeStr || $vFechaStr > $hastaStr) continue;

                $eventos[] = [
                    'id' => $v['id'] ?? ('vacaciones_' . $idx),
                    'fecha' => $vFechaStr,
                    'created_at' => $v['fecha_registro'] ?? ($vFechaStr . ' 08:00:00'),
                    'tipo' => 'VACACIONES',
                    'subtipo' => 'VACACIONES',
                    'titulo' => 'Periodo Vacacional',
                    'descripcion' => $v['motivo'] ?? 'Día de vacaciones disfrutado',
                    'detalles' => 'Vacaciones autorizadas y programadas',
                    'origen' => 'Control de Operadores',
                    'usuario' => $v['usuario'] ?? 'Recursos Humanos',
                    'badge_color' => '#854d0e',
                    'badge_bg' => '#fef08a',
                    'icono' => 'sun',
                    'meta' => $v
                ];
            }

            // G. Incapacidades
            foreach ($incapacidadesDetalle as $idx => $inc) {
                if (!is_array($inc)) continue;
                $incFechaStr = $this->normalizarFechaEvento($inc['fecha'] ?? null);
                if (!$incFechaStr || $incFechaStr < $desdeStr || $incFechaStr > $hastaStr) continue;

                $eventos[] = [
                    'id' => $inc['id'] ?? ('incapacidad_' . $idx),
                    'fecha' => $incFechaStr,
                    'created_at' => $inc['fecha_registro'] ?? ($incFechaStr . ' 08:00:00'),
                    'tipo' => 'INCAPACIDAD',
                    'subtipo' => 'MEDICA',
                    'titulo' => 'Incapacidad Médica',
                    'descripcion' => $inc['motivo'] ?? 'Incapacidad médica expedida',
                    'detalles' => 'Amparada por dictamen médico oficial',
                    'origen' => 'Control de Operadores',
                    'usuario' => $inc['usuario'] ?? 'Servicios Médicos',
                    'badge_color' => '#1e40af',
                    'badge_bg' => '#bfdbfe',
                    'icono' => 'shield',
                    'meta' => $inc
                ];
            }

            // H. Amonestaciones y Sanciones
            foreach ($amonestacionesDetalle as $idx => $am) {
                if (!is_array($am)) continue;
                $amFechaStr = $this->normalizarFechaEvento($am['fecha'] ?? null);
                if (!$amFechaStr || $amFechaStr < $desdeStr || $amFechaStr > $hastaStr) continue;

                $eventos[] = [
                    'id' => $am['id'] ?? ('amonestacion_' . $idx),
                    'fecha' => $amFechaStr,
                    'created_at' => $am['fecha_registro'] ?? ($amFechaStr . ' 08:00:00'),
                    'tipo' => 'AMONESTACION',
                    'subtipo' => 'SANCION',
                    'titulo' => 'Amonestación Administrativa',
                    'descripcion' => $am['motivo'] ?? ($am['observaciones'] ?? 'Amonestación asentada'),
                    'detalles' => 'Acta o amonestación en expediente',
                    'origen' => 'Control de Operadores',
                    'usuario' => $am['usuario'] ?? 'Administrador',
                    'badge_color' => '#b45309',
                    'badge_bg' => '#fef3c7',
                    'icono' => 'alert-circle',
                    'meta' => $am
                ];
            }

            // H2. Accidentes / Siniestros
            foreach ($accidentesDetalle as $idx => $acc) {
                if (!is_array($acc)) continue;
                $accFechaStr = $this->normalizarFechaEvento($acc['fecha'] ?? null);
                if (!$accFechaStr || $accFechaStr < $desdeStr || $accFechaStr > $hastaStr) continue;

                $eventos[] = [
                    'id' => $acc['id'] ?? ('accidente_' . $idx),
                    'fecha' => $accFechaStr,
                    'created_at' => $acc['fecha_registro'] ?? ($accFechaStr . ' 08:00:00'),
                    'tipo' => 'AMONESTACION',
                    'subtipo' => 'ACCIDENTE / SINIESTRO',
                    'titulo' => 'Accidente / Siniestro Registrado',
                    'descripcion' => $acc['motivo'] ?? ($acc['descripcion'] ?? ($acc['observaciones'] ?? 'Siniestro vial registrado en expediente')),
                    'detalles' => !empty($acc['unidad']) ? "Unidad: {$acc['unidad']}" : 'Registrado en expediente de siniestros',
                    'origen' => 'Control de Operadores',
                    'usuario' => $acc['usuario'] ?? 'Administrador',
                    'badge_color' => '#b91c1c',
                    'badge_bg' => '#fee2e2',
                    'icono' => 'alert-triangle',
                    'meta' => $acc
                ];
            }

            // H3. Reconocimientos
            foreach ($reconocimientosDetalle as $idx => $rec) {
                if (!is_array($rec)) continue;
                $recFechaStr = $this->normalizarFechaEvento($rec['fecha'] ?? null);
                if (!$recFechaStr || $recFechaStr < $desdeStr || $recFechaStr > $hastaStr) continue;

                $eventos[] = [
                    'id' => $rec['id'] ?? ('reconocimiento_' . $idx),
                    'fecha' => $recFechaStr,
                    'created_at' => $rec['fecha_registro'] ?? ($recFechaStr . ' 08:00:00'),
                    'tipo' => 'BITACORA',
                    'subtipo' => 'RECONOCIMIENTO',
                    'titulo' => 'Reconocimiento al Desempeño',
                    'descripcion' => $rec['motivo'] ?? ($rec['observaciones'] ?? 'Reconocimiento otorgado al operador'),
                    'detalles' => 'Asentado en expediente del operador',
                    'origen' => 'Control de Operadores',
                    'usuario' => $rec['usuario'] ?? 'Administrador',
                    'badge_color' => '#15803d',
                    'badge_bg' => '#dcfce7',
                    'icono' => 'award',
                    'meta' => $rec
                ];
            }

            // I. Auditoría / Bitácora de Conductor
            if (Schema::hasTable('bitacora_conductores')) {
                try {
                    $bitacoras = DB::table('bitacora_conductores')
                        ->where(function ($q) use ($conductor, $candidatosTarjeton) {
                            $q->where('conductor_id', $conductor->id);
                            if (!empty($candidatosTarjeton)) {
                                $q->orWhereIn('tarjeton', $candidatosTarjeton);
                            } elseif (!empty($conductor->tarjeton)) {
                                $q->orWhere('tarjeton', $conductor->tarjeton);
                            }
                        })
                        ->whereBetween('fecha', [$desdeStr, $hastaStr])
                        ->orderBy('created_at', 'desc')
                        ->get();

                    foreach ($bitacoras as $b) {
                        if (in_array($b->tipo_accion, [
                            'CREACION', 'EDICION', 'BAJA', 'REINGRESO', 'SUBIR_FOTO', 'SUBIR_QR',
                            'FALTA_ELIMINADA', 'CAMBIO_A_RESERVA', 'CAMBIO_A_MANIOBRISTA', 'RETIRO_CONDUCTOR'
                        ])) {
                            $eventos[] = [
                                'id' => 'bitacora_' . $b->id,
                                'fecha' => $b->fecha,
                                'created_at' => $b->created_at,
                                'tipo' => 'BITACORA',
                                'subtipo' => $b->tipo_accion,
                                'titulo' => 'Auditoría: ' . str_replace('_', ' ', $b->tipo_accion),
                                'descripcion' => $b->detalles ?: "Acción de {$b->tipo_accion} en expediente",
                                'detalles' => "Usuario auditor: " . ($b->usuario_nombre ?? 'Sistema'),
                                'origen' => 'Auditoría Operativa',
                                'usuario' => $b->usuario_nombre ?? 'Sistema',
                                'badge_color' => '#475569',
                                'badge_bg' => '#f1f5f9',
                                'icono' => 'file-text',
                                'meta' => (array)$b
                            ];
                        }
                    }
                } catch (\Throwable $e) {
                    \Log::error('Error consultando bitacora_conductores en historial: ' . $e->getMessage());
                }
            }

            // Ordenar todos los eventos cronológicamente (más recientes primero)
            usort($eventos, function ($a, $b) {
                $cmp = strcmp($b['fecha'], $a['fecha']);
                if ($cmp !== 0) return $cmp;
                return strcmp($b['created_at'] ?? '', $a['created_at'] ?? '');
            });

            // Resumen Estadístico (contabilizando días únicos de asistencia para evitar doble conteo el mismo día)
            $totAsistencias = collect($eventos)->whereIn('tipo', ['ASISTENCIA', 'PERMUTA_AP'])->pluck('fecha')->unique()->count();
            $totFaltasInj = collect($eventos)->where('tipo', 'FALTA')->pluck('fecha')->unique()->count();
            $totFaltasJust = collect($eventos)->where('tipo', 'FALTA_JUSTIFICADA')->pluck('fecha')->unique()->count();
            $totDescansos = collect($eventos)->whereIn('tipo', ['DESCANSO', 'PERMUTA_DP'])->pluck('fecha')->unique()->count();
            $totPermutasAP = collect($eventos)->where('tipo', 'PERMUTA_AP')->count();
            $totPermutasDP = collect($eventos)->where('tipo', 'PERMUTA_DP')->count();
            $totPermisos = collect($eventos)->where('tipo', 'PERMISO')->count();
            $totVacaciones = collect($eventos)->where('tipo', 'VACACIONES')->count();
            $totIncapacidades = collect($eventos)->where('tipo', 'INCAPACIDAD')->count();
            $totRetardos = collect($eventos)->where('tipo', 'RETARDO')->count();
            $totAmonestaciones = collect($eventos)->where('tipo', 'AMONESTACION')->count();
            $totDespachosRelevo = collect($eventos)->whereIn('subtipo', ['RELEVO', 'RELEVO_HOY'])->count();

            $divisorLaboral = $totAsistencias + $totFaltasInj;
            $tasaAsistencia = $divisorLaboral > 0 ? round(($totAsistencias / $divisorLaboral) * 100, 1) : 100.0;

            // Matriz día a día en el rango
            $matrizDias = [];
            $eventosPorDia = [];
            foreach ($eventos as $ev) {
                $f = $ev['fecha'];
                if (!isset($eventosPorDia[$f])) {
                    $eventosPorDia[$f] = [];
                }
                $eventosPorDia[$f][] = $ev;
            }

            foreach ($fechasPeriodo as $fStr) {
                $evsDelDia = $eventosPorDia[$fStr] ?? [];
                $codigoPrincipal = '-';
                $etiqueta = 'Sin registro';

                if (!empty($evsDelDia)) {
                    $tipos = array_column($evsDelDia, 'tipo');
                    if (in_array('FALTA', $tipos)) {
                        $codigoPrincipal = 'F';
                        $etiqueta = 'Falta Injustificada';
                    } elseif (in_array('FALTA_JUSTIFICADA', $tipos)) {
                        $codigoPrincipal = 'FJ';
                        $etiqueta = 'Falta Justificada';
                    } elseif (in_array('INCAPACIDAD', $tipos)) {
                        $codigoPrincipal = 'I';
                        $etiqueta = 'Incapacidad';
                    } elseif (in_array('VACACIONES', $tipos)) {
                        $codigoPrincipal = 'V';
                        $etiqueta = 'Vacaciones';
                    } elseif (in_array('PERMUTA_AP', $tipos)) {
                        $codigoPrincipal = 'AP';
                        $etiqueta = 'Asistencia (Permuta)';
                    } elseif (in_array('PERMUTA_DP', $tipos)) {
                        $codigoPrincipal = 'DP';
                        $etiqueta = 'Descanso (Permuta)';
                    } elseif (in_array('DESCANSO', $tipos)) {
                        $codigoPrincipal = 'D';
                        $etiqueta = 'Descanso Programado';
                    } elseif (in_array('PERMISO', $tipos)) {
                        $codigoPrincipal = 'P';
                        $etiqueta = 'Permiso Autorizado';
                    } elseif (in_array('RETARDO', $tipos)) {
                        $codigoPrincipal = 'R';
                        $etiqueta = 'Retardo';
                    } elseif (in_array('ASISTENCIA', $tipos)) {
                        $codigoPrincipal = 'A';
                        $etiqueta = 'Asistencia en Despacho';
                    } else {
                        $codigoPrincipal = 'MOV';
                        $etiqueta = 'Movimiento en expediente';
                    }
                }

                $matrizDias[] = [
                    'fecha' => $fStr,
                    'dia_semana' => Carbon::parse($fStr)->locale('es')->isoFormat('dddd'),
                    'codigo' => $codigoPrincipal,
                    'etiqueta' => $etiqueta,
                    'eventos' => $evsDelDia
                ];
            }

            return response()->json([
                'conductor' => [
                    'id' => $conductor->id,
                    'tarjeton' => $conductor->tarjeton,
                    'nombres' => $conductor->nombres,
                    'apellidos' => $conductor->apellidos,
                    'nombre_completo' => $conductor->nombre ?: trim(($conductor->nombres ?? '') . ' ' . ($conductor->apellidos ?? '')),
                    'foto' => $conductor->foto,
                    'tipo_tarjeton' => $conductor->tipo_tarjeton,
                    'estatus' => $conductor->estatus,
                    'estado_servicio' => $conductor->estado_servicio,
                    'puesto' => $conductor->puesto,
                    'categoria' => $conductor->categoria,
                    'turno' => $conductor->turno,
                    'jornada' => $conductor->jornada,
                    'telefono' => $conductor->telefono,
                    'fecha_ingreso' => $conductor->fecha_ingreso,
                    'fecha_reingreso' => $conductor->fecha_reingreso,
                    'fecha_contrato' => $conductor->fecha_contrato,
                    'numero_empleado' => $conductor->numero_empleado,
                    'validacion_rh_daf' => (bool) ($conductor->validacion_rh_daf ?? false),
                    'inhabilitacion_info' => $conductor->evaluarInhabilitacionFaltas(),
                ],
                'rango' => [
                    'desde' => $desdeStr,
                    'hasta' => $hastaStr,
                    'dias_totales' => count($fechasPeriodo),
                ],
                'resumen' => [
                    'dias_totales' => count($fechasPeriodo),
                    'asistencias' => $totAsistencias,
                    'faltas_injustificadas' => $totFaltasInj,
                    'faltas_justificadas' => $totFaltasJust,
                    'faltas_totales' => $totFaltasInj + $totFaltasJust,
                    'descansos' => $totDescansos,
                    'permutas_ap' => $totPermutasAP,
                    'permutas_dp' => $totPermutasDP,
                    'permutas_totales' => $totPermutasAP + $totPermutasDP,
                    'permisos' => $totPermisos,
                    'vacaciones' => $totVacaciones,
                    'incapacidades' => $totIncapacidades,
                    'retardos' => $totRetardos,
                    'amonestaciones' => $totAmonestaciones,
                    'despachos_relevo' => $totDespachosRelevo,
                    'tasa_asistencia_pct' => $tasaAsistencia,
                    'total_eventos' => count($eventos),
                ],
                'eventos' => $eventos,
                'matriz_dias' => $matrizDias,
            ]);

        } catch (\Throwable $e) {
            \Log::error('Error en getHistorialCompleto: ' . $e->getMessage() . ' ' . $e->getTraceAsString());
            return response()->json([
                'error' => 'Error al obtener el historial completo del conductor: ' . $e->getMessage()
            ], 500);
        }
    }

    /**
     * Limpia faltas duplicadas de un conductor (misma fecha no justificada).
     */
    public function limpiarDuplicadosConductor($conductor)
    {
        if (!$conductor) return false;

        $rawDetalle = $conductor->faltas_detalle;
        $detalle = [];
        if (is_array($rawDetalle)) {
            $detalle = $rawDetalle;
        } elseif (is_string($rawDetalle) && !empty($rawDetalle)) {
            $parsed = json_decode($rawDetalle, true);
            if (is_array($parsed)) $detalle = $parsed;
        }

        if (empty($detalle)) return false;

        $fechasNoJustificadasVistas = [];
        $nuevoDetalle = [];
        $huboCambios = false;

        foreach ($detalle as $item) {
            if (!is_array($item)) continue;
            $fecha = isset($item['fecha']) ? substr((string)$item['fecha'], 0, 10) : '';
            $estado = $item['estado'] ?? 'pendiente';
            $esJust = (!empty($item['justificada'])) || $estado === 'justificada';
            $esRetardo = $estado === 'retardo';

            if (!$esJust && !$esRetardo && !empty($fecha)) {
                if (isset($fechasNoJustificadasVistas[$fecha])) {
                    // Es un duplicado de falta no justificada para la misma fecha laboral
                    $huboCambios = true;
                    continue;
                }
                $fechasNoJustificadasVistas[$fecha] = true;
            }

            $nuevoDetalle[] = $item;
        }

        if ($huboCambios) {
            $conductor->faltas_detalle = $nuevoDetalle;

            $pendientesCount = 0;
            foreach ($nuevoDetalle as $item) {
                if (is_array($item)) {
                    $esJust = (!empty($item['justificada'])) || (isset($item['estado']) && $item['estado'] === 'justificada');
                    if (!$esJust && (!isset($item['estado']) || $item['estado'] !== 'retardo')) {
                        $pendientesCount++;
                    }
                }
            }
            $conductor->faltas = $pendientesCount;

            $eval = $conductor->evaluarInhabilitacionFaltas();
            if (!$eval['inhabilitado'] && $conductor->estatus === 'inhabilitado') {
                $conductor->estatus = 'activo';
            }
            $conductor->save();
            return true;
        }

        return false;
    }

    /**
     * Endpoint API para limpiar faltas duplicadas de un conductor específico.
     */
    public function limpiarFaltasDuplicadas(Request $request, $id)
    {
        $conductor = is_numeric($id) ? Conductor::find($id) : null;
        if (!$conductor) {
            $conductor = Conductor::where('tarjeton', $id)
                ->orWhere('tarjeton', str_pad((string)$id, 4, '0', STR_PAD_LEFT))
                ->orWhere('tarjeton', ltrim((string)$id, '0'))
                ->firstOrFail();
        }

        $limpiado = $this->limpiarDuplicadosConductor($conductor);

        return response()->json([
            'message' => $limpiado ? 'Faltas duplicadas eliminadas exitosamente.' : 'El expediente no contenía faltas duplicadas.',
            'faltas_actuales' => $conductor->fresh()->faltas,
            'conductor' => $conductor->fresh()
        ]);
    }

    /**
     * Endpoint API para limpiar faltas duplicadas de todos los conductores del sistema.
     */
    public function limpiarTodasFaltasDuplicadas(Request $request)
    {
        $conductores = Conductor::whereNotNull('faltas_detalle')->get();
        $totalLimpiados = 0;

        foreach ($conductores as $c) {
            if ($this->limpiarDuplicadosConductor($c)) {
                $totalLimpiados++;
            }
        }

        return response()->json([
            'message' => "Proceso completado. Se limpiaron faltas duplicadas en {$totalLimpiados} conductor(es).",
            'total_limpiados' => $totalLimpiados
        ]);
    }
}
