<?php

namespace App\Http\Controllers\API;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Carbon\Carbon;
use App\Helpers\BitacoraHelper;
use App\Helpers\BitacoraConductorHelper;
use App\Models\Conductor;
use App\Services\SyncService;

class PlataformaController extends Controller
{
    /**
     * Genera candidatos de búsqueda para un número de tarjetón
     * admitiendo variaciones de ceros a la izquierda (ej. '13', '013', '0013').
     */
    public static function obtenerCandidatosTarjeton(?string $tarjeton): array
    {
        if ($tarjeton === null || trim((string)$tarjeton) === '') {
            return [];
        }
        $raw = trim((string)$tarjeton);
        $clean = ltrim($raw, '0');
        if ($clean === '') {
            $clean = '0';
        }
        $pad4 = str_pad($clean, 4, '0', STR_PAD_LEFT);
        $pad3 = str_pad($clean, 3, '0', STR_PAD_LEFT);

        return array_values(array_unique(array_filter([$raw, $clean, $pad4, $pad3])));
    }

    /**
     * Busca un conductor por tarjetón de forma estricta (sin cruces con el autoincremental id).
     */
    public static function buscarConductorPorTarjeton(?string $tarjeton)
    {
        if ($tarjeton === null || trim((string)$tarjeton) === '') {
            return null;
        }
        $raw = trim((string)$tarjeton);

        // 1. Coincidencia exacta primero
        $exacto = DB::table('conductores')->where('tarjeton', $raw)->first();
        if ($exacto) {
            return $exacto;
        }

        // 2. Coincidencia con formatos candidatos (con/sin ceros a la izquierda)
        $candidatos = self::obtenerCandidatosTarjeton($raw);
        if (empty($candidatos)) {
            return null;
        }

        return DB::table('conductores')
            ->whereIn('tarjeton', $candidatos)
            ->first();
    }

    public function registrarMovimiento(Request $request)
    {
        $request->validate([
            'numero_eco' => 'required|string',
            'tipo' => 'required|string',
            'tipo_movimiento' => 'required|string|in:INCORPORACION,DESINCORPORACION,ASIGNACION_CONDUCTOR,RETIRO_CONDUCTOR',
            'conductor' => 'nullable|string',
            'ruta' => 'nullable|string',
            'motivo' => 'nullable|string',
            'estatus_nuevo' => 'nullable|string|in:RESERVA,MANTENIMIENTO,PATIO NORTE,PERCANCE',
            'reemplazo_activo' => 'nullable|boolean',
            'eco_reemplazo' => 'nullable|string',
            'unidad_reemplazo' => 'nullable|string',
            'tarjeton_reemplazo' => 'nullable|string',
            'conductor_reemplazo' => 'nullable|string',
            'ruta_reemplazo' => 'nullable|string',
            'corrida_reemplazo' => 'nullable|string',
            'cambio_operador_activo' => 'nullable|boolean',
            'numero_tarjeton_nuevo' => 'nullable|string',
            'numero_tarjeton' => 'nullable|string',
            'tarjeton_conductor_anterior' => 'nullable|string',
            'nombre_conductor_anterior' => 'nullable|string',
            'numero_tarjeton_anterior' => 'nullable|string',
        ]);

        DB::beginTransaction();
        try {
            $numeroEco = trim((string) $request->numero_eco);
            $numeroEcoClean = ltrim($numeroEco, '0');
            $numeroEcoPad = str_pad($numeroEcoClean === '' ? '0' : $numeroEcoClean, 3, '0', STR_PAD_LEFT);
            $ecoCandidates = array_values(array_unique([$numeroEco, $numeroEcoClean, $numeroEcoPad]));
            $tipoMovimiento = $request->tipo_movimiento;
            $usuarioId = auth()->id();

            Log::info('Buscando unidad con numero_eco:', ['numero_eco' => $numeroEco, 'candidatos' => $ecoCandidates, 'movimiento' => $tipoMovimiento]);

            $unidad = DB::table('unidades')
                ->whereIn('numero_eco', $ecoCandidates)
                ->first();

            if (!$unidad) {
                Log::warning('Unidad no encontrada', ['numero_eco' => $numeroEco, 'candidatos' => $ecoCandidates]);
                return response()->json([
                    'error' => 'Unidad no encontrada',
                    'busqueda' => ['numero_eco' => $numeroEco]
                ], 404);
            }

            $unidadId = $unidad->id;

            $registroOperativo = DB::table('informacion_operativa')
                ->where('unidad_id', $unidadId)
                ->first();

            $estatusAnteriorRaw = $registroOperativo->estatus ?? 'RESERVA';
            $estatusAnterior = strtoupper(trim($estatusAnteriorRaw));
            $estatusNuevo = $estatusAnterior;

            $conductorAnteriorRegistro = $registroOperativo
                ? (!empty($registroOperativo->numero_tarjeton)
                    ? $registroOperativo->numero_tarjeton
                    : (!empty($registroOperativo->nombre_conductor)
                        ? $registroOperativo->nombre_conductor
                        : ($registroOperativo->mantenimiento_tarjeton ?? $registroOperativo->mantenimiento_conductor ?? null)))
                : null;

            $datosUpdate = [];
            $mensajeBitacora = "";

            if ($tipoMovimiento === 'INCORPORACION') {
                if ($estatusAnterior === 'OPERACION') {
                    return response()->json(['error' => 'La unidad ya está en operación'], 422);
                }
                $estatusNuevo = 'OPERACION';
                $datosUpdate['estatus'] = strtolower($estatusNuevo);
                $datosUpdate['hora_real_salida_patio'] = !empty($registroOperativo->hora_real_salida_patio) ? $registroOperativo->hora_real_salida_patio : (!empty($registroOperativo->hora_salida) ? $registroOperativo->hora_salida : date('H:i:s'));
                $datosUpdate['motivo_estatus'] = 'INCORPORACION';
                $datosUpdate['falla'] = null;
                $datosUpdate['motivo'] = null;

                // Si la unidad tenía un encierro registrado previamente hoy, liberarlo/eliminarlo
                $fechaHoyMex = Carbon::now('America/Mexico_City')->toDateString();
                DB::table('historial_operativo')
                    ->where('unidad_id', $unidadId)
                    ->where('fecha_historial', $fechaHoyMex)
                    ->where('momento', 'ENCIERRO')
                    ->delete();
                
                // Asignar conductor y ruta al incorporar
                $datosUpdate['numero_tarjeton'] = $request->conductor;
                if ($request->conductor) {
                    $cond = self::buscarConductorPorTarjeton($request->conductor);
                    if ($cond) {
                        if ($cond->estatus === 'inhabilitado') {
                            return response()->json(['error' => 'El conductor seleccionado está NO ASIGNADO por acumulación de faltas.'], 422);
                        }
                        $datosUpdate['numero_tarjeton'] = $cond->tarjeton;
                        $nombreCond = trim(($cond->nombres ?? '') . ' ' . ($cond->apellidos ?? ''));
                        if (empty($nombreCond)) {
                            $nombreCond = trim(($cond->apellidos ?? '') . ' ' . ($cond->nombres ?? ''));
                        }
                        $datosUpdate['nombre_conductor'] = $nombreCond;
                        DB::table('conductores')->where('id', $cond->id)->update(['estado_servicio' => 'en_servicio']);
                        DespachoController::asignarAsistenciaConductorIndividual(
                            Conductor::find($cond->id),
                            $fechaHoyMex,
                            [
                                'numero_eco' => $unidad->numero_eco ?? null,
                                'ruta' => $request->ruta,
                                'hora_salida' => $datosUpdate['hora_real_salida_patio'],
                                'es_relevo' => false,
                                'motivo' => "Incorporación a operación en Unidad " . ($unidad->numero_eco ?? '') . " (Ruta " . ($request->ruta ?? '') . ")"
                            ]
                        );
                    }
                }
                $datosUpdate['ruta'] = $request->ruta;

                $mensajeBitacora = "INCORPORACIÓN - CONDUCTOR: " . strtoupper($request->conductor ?? 'SIN ASIGNAR') . ", RUTA: " . strtoupper($request->ruta ?? 'SIN RUTA');

            } else if ($tipoMovimiento === 'DESINCORPORACION') {
                if ($estatusAnterior !== 'OPERACION') {
                    return response()->json(['error' => 'La unidad no está en operación, no se puede desincorporar'], 422);
                }
                $estatusNuevo = $request->estatus_nuevo ?? 'RESERVA';
                $datosUpdate['estatus'] = strtolower($estatusNuevo);
                $datosUpdate['motivo_estatus'] = $request->motivo ? strtoupper($request->motivo) : strtoupper($estatusNuevo);
                $datosUpdate['motivo'] = $request->motivo ? strtoupper($request->motivo) : strtoupper($estatusNuevo);
                if (strtoupper($estatusNuevo) === 'MANTENIMIENTO') {
                    $datosUpdate['falla'] = $request->motivo ? strtoupper($request->motivo) : 'MANTENIMIENTO';
                }
                
                // Preservar datos operativos de la unidad desincorporada en mantenimiento_*
                $datosUpdate['mantenimiento_conductor'] = !empty($registroOperativo->nombre_conductor)
                    ? $registroOperativo->nombre_conductor
                    : ($registroOperativo->mantenimiento_conductor ?? null);
                $datosUpdate['mantenimiento_tarjeton'] = !empty($registroOperativo->numero_tarjeton)
                    ? $registroOperativo->numero_tarjeton
                    : ($registroOperativo->mantenimiento_tarjeton ?? null);
                $datosUpdate['mantenimiento_ruta'] = !empty($registroOperativo->ruta)
                    ? $registroOperativo->ruta
                    : ($registroOperativo->mantenimiento_ruta ?? null);
                $datosUpdate['mantenimiento_corrida'] = !empty($registroOperativo->corridas)
                    ? $registroOperativo->corridas
                    : ($registroOperativo->mantenimiento_corrida ?? null);

                // Limpiar conductor y ruta en servicio activo al desincorporar
                if ($registroOperativo && $registroOperativo->numero_tarjeton) {
                    $tarjetonCandidates = self::obtenerCandidatosTarjeton($registroOperativo->numero_tarjeton);
                    if (!empty($tarjetonCandidates)) {
                        DB::table('conductores')
                            ->whereIn('tarjeton', $tarjetonCandidates)
                            ->update(['estado_servicio' => 'disponible']);
                    }
                }
                $datosUpdate['nombre_conductor'] = null;
                $datosUpdate['numero_tarjeton'] = null;
                $datosUpdate['ruta'] = null;
                $datosUpdate['corridas'] = null;
                $datosUpdate['ciclo'] = null;
                if (strtoupper($estatusNuevo) !== 'MANTENIMIENTO') {
                    $datosUpdate['falla'] = null;
                }
                $datosUpdate['hora_salida_patio'] = null;
                $datosUpdate['acople'] = null;
                $datosUpdate['hora_real_salida_patio'] = null;
                $datosUpdate['relevo_tarjeton'] = null;
                $datosUpdate['relevo_conductor'] = null;
                $datosUpdate['relevo_hora'] = null;
                $datosUpdate['tarjeton_maniobrista'] = null;
                $datosUpdate['nombre_maniobrista'] = null;
                $datosUpdate['patio_norte'] = 'false';
                $datosUpdate['transporte_patio_norte'] = 'false';

                $mensajeBitacora = "DESINCORPORACIÓN A " . strtoupper($estatusNuevo) . ($request->motivo ? " - MOTIVO: " . strtoupper($request->motivo) : "");

                // ✅ Procesar unidad de reemplazo
                if ($request->reemplazo_activo && $request->eco_reemplazo) {
                    $ecoReemplazo = trim((string) $request->eco_reemplazo);
                    $ecoReemplazoClean = ltrim($ecoReemplazo, '0');
                    $ecoReemplazoPad = str_pad($ecoReemplazoClean === '' ? '0' : $ecoReemplazoClean, 3, '0', STR_PAD_LEFT);
                    $reemplazoCandidates = array_values(array_unique([$ecoReemplazo, $ecoReemplazoClean, $ecoReemplazoPad]));

                    $unidadReemplazo = null;
                    if (!empty($request->unidad_id_reemplazo)) {
                        $unidadReemplazo = DB::table('unidades')->where('id', $request->unidad_id_reemplazo)->first();
                    }
                    if (!$unidadReemplazo) {
                        $unidadReemplazo = DB::table('unidades')
                            ->whereIn('numero_eco', $reemplazoCandidates)
                            ->first();
                    }

                    if (!$unidadReemplazo) {
                        return response()->json(['error' => 'Unidad de reemplazo no encontrada: ' . $ecoReemplazo], 404);
                    }

                    $registroReemplazo = DB::table('informacion_operativa')
                        ->where('unidad_id', $unidadReemplazo->id)
                        ->first();

                    $estatusAnteriorReemplazo = strtoupper(trim($registroReemplazo->estatus ?? 'RESERVA'));

                    // 1. Tipo de transporte de la unidad de reemplazo
                    $nombreTransporteReemplazo = null;
                    if (!empty($unidadReemplazo->transporte_id)) {
                        $nombreTransporteReemplazo = DB::table('transportes')->where('id', $unidadReemplazo->transporte_id)->value('nombre');
                    }
                    $tipoParaReemplazo = strtoupper(trim(
                        $request->tipo_reemplazo
                        ?? $nombreTransporteReemplazo
                        ?? $registroReemplazo->tipo
                        ?? $unidadReemplazo->tipo
                        ?? $registroOperativo->tipo
                        ?? $request->tipo
                        ?? 'URBANUSS'
                    ));

                    // 2. Tarjetón y Conductor
                    $tarjetonReemplazo = !empty($request->tarjeton_reemplazo)
                        ? trim($request->tarjeton_reemplazo)
                        : ($registroOperativo->numero_tarjeton ?? null);

                    $nombreConductorReemplazo = null;
                    if ($tarjetonReemplazo) {
                        $conductorR = self::buscarConductorPorTarjeton($tarjetonReemplazo);
                        if ($conductorR) {
                            $tarjetonReemplazo = $conductorR->tarjeton;
                            $nombreConductorReemplazo = trim(($conductorR->nombres ?? '') . ' ' . ($conductorR->apellidos ?? ''));
                            if (empty($nombreConductorReemplazo)) {
                                $nombreConductorReemplazo = trim(($conductorR->apellidos ?? '') . ' ' . ($conductorR->nombres ?? ''));
                            }
                            // Marcar al conductor en servicio
                            DB::table('conductores')->where('id', $conductorR->id)->update(['estado_servicio' => 'en_servicio']);
                        }
                    }

                    if (empty($nombreConductorReemplazo)) {
                        $nombreConductorReemplazo = !empty($request->conductor_reemplazo)
                            ? trim($request->conductor_reemplazo)
                            : ($registroOperativo->nombre_conductor ?? null);
                    }

                    // Si hay tarjetón, evitar duplicidad en cualquier otra unidad
                    if ($tarjetonReemplazo) {
                        DB::table('informacion_operativa')
                            ->where('unidad_id', '!=', $unidadReemplazo->id)
                            ->where('numero_tarjeton', $tarjetonReemplazo)
                            ->update([
                                'numero_tarjeton' => null,
                                'nombre_conductor' => null
                            ]);
                    }

                    // 3. Ruta y Corridas
                    $rutaReemplazo = (!empty($request->ruta_reemplazo) && !in_array($request->ruta_reemplazo, ['Sin ruta', 'Sin ruta asignada', 'SELECCIONAR'], true))
                        ? trim($request->ruta_reemplazo)
                        : ($registroOperativo->ruta ?? null);

                    $corridaReemplazo = ($request->corrida_reemplazo !== null && trim((string)$request->corrida_reemplazo) !== '')
                        ? trim((string)$request->corrida_reemplazo)
                        : ($registroOperativo->corridas ?? null);

                    // 4. Horas y ciclo
                    $horaSalidaPatioParaReemplazo = !empty($registroOperativo->hora_salida_patio)
                        ? $registroOperativo->hora_salida_patio
                        : ($registroOperativo->hora_programada ?? null);

                    $acopleParaReemplazo = !empty($registroOperativo->acople)
                        ? $registroOperativo->acople
                        : null;

                    $horaRealSalidaParaReemplazo = !empty($registroOperativo->hora_real_salida_patio)
                        ? $registroOperativo->hora_real_salida_patio
                        : (!empty($registroOperativo->hora_salida) ? $registroOperativo->hora_salida : date('H:i:s'));

                    $cicloParaReemplazo = !empty($registroOperativo->ciclo)
                        ? $registroOperativo->ciclo
                        : null;

                    // 5. Relevos y maniobristas
                    $relevoTarjeton = $registroOperativo->relevo_tarjeton ?? null;
                    $relevoConductor = $registroOperativo->relevo_conductor ?? null;
                    $relevoHora = $registroOperativo->relevo_hora ?? null;
                    $tarjetonManiobrista = $registroOperativo->tarjeton_maniobrista ?? null;
                    $nombreManiobrista = $registroOperativo->nombre_maniobrista ?? null;
                    $transportePatioNorte = filter_var($registroOperativo->transporte_patio_norte ?? false, FILTER_VALIDATE_BOOLEAN);
                    $patioNorte = filter_var($registroOperativo->patio_norte ?? false, FILTER_VALIDATE_BOOLEAN);

                    $datosReemplazo = [
                        'tipo'                  => $tipoParaReemplazo,
                        'estatus'               => 'operacion',
                        'numero_tarjeton'       => $tarjetonReemplazo,
                        'nombre_conductor'      => $nombreConductorReemplazo,
                        'ruta'                  => $rutaReemplazo,
                        'corridas'              => ($corridaReemplazo !== null && $corridaReemplazo !== '') ? (int)$corridaReemplazo : null,
                        'hora_salida_patio'     => $horaSalidaPatioParaReemplazo,
                        'acople'                => $acopleParaReemplazo,
                        'hora_real_salida_patio'=> $horaRealSalidaParaReemplazo,
                        'ciclo'                 => $cicloParaReemplazo,
                        'relevo_tarjeton'       => $relevoTarjeton,
                        'relevo_conductor'      => $relevoConductor,
                        'relevo_hora'           => $relevoHora,
                        'tarjeton_maniobrista'  => $tarjetonManiobrista,
                        'nombre_maniobrista'    => $nombreManiobrista,
                        'transporte_patio_norte'=> $transportePatioNorte,
                        'patio_norte'           => $patioNorte,
                        'motivo_estatus'        => 'REEMPLAZO DE ECO ' . $numeroEco,
                        'cambio_desde'          => $numeroEco,
                        'cambio_motivo'         => $request->motivo ? strtoupper($request->motivo) : 'REEMPLAZO',
                        'falla'                 => null,
                        'motivo'                => null,
                        'hora_encierro'         => $registroOperativo->hora_encierro ?? null,
                    ];
                    
                    // Limpiamos el conductor de la unidad original, ya que se pasó al reemplazo
                    $datosUpdate['numero_tarjeton'] = null;
                    $datosUpdate['nombre_conductor'] = null;

                    foreach (['patio_norte', 'transporte_patio_norte', 'itinerario'] as $boolCol) {
                        if (array_key_exists($boolCol, $datosReemplazo)) {
                            $val = filter_var($datosReemplazo[$boolCol], FILTER_VALIDATE_BOOLEAN);
                            $datosReemplazo[$boolCol] = $val ? 'true' : 'false';
                        }
                    }

                    if ($registroReemplazo) {
                        DB::table('informacion_operativa')
                            ->where('id', $registroReemplazo->id)
                            ->update($datosReemplazo);
                    } else {
                        DB::table('informacion_operativa')->insert(array_merge(
                            $datosReemplazo,
                            [
                                'unidad_id'      => $unidadReemplazo->id,
                                'fecha_registro' => Carbon::now(),
                            ]
                        ));
                    }

                    // Si la unidad de reemplazo tenía un encierro previo hoy, liberarlo/eliminarlo
                    $fechaHoyMexReemplazo = Carbon::now('America/Mexico_City')->toDateString();
                    DB::table('historial_operativo')
                        ->where('unidad_id', $unidadReemplazo->id)
                        ->where('fecha_historial', $fechaHoyMexReemplazo)
                        ->where('momento', 'ENCIERRO')
                        ->delete();

                    // Registrar en historial_operativo que la unidad original fue reemplazada/desincorporada
                    $horaEncierroSaliente = Carbon::now('America/Mexico_City')->format('H:i:s');
                    $histColsPlat = array_flip(Schema::getColumnListing('historial_operativo'));
                    $insertEncierroPlat = [
                        'unidad_id'       => $unidadId,
                        'ruta'            => $registroOperativo->ruta ?? null,
                        'numero_tarjeton' => $registroOperativo->numero_tarjeton ?? null,
                        'nombre_conductor'=> $registroOperativo->nombre_conductor ?? null,
                        'relevo_tarjeton' => $registroOperativo->relevo_tarjeton ?? null,
                        'relevo_conductor'=> $registroOperativo->relevo_conductor ?? null,
                        'relevo_hora'     => $registroOperativo->relevo_hora ?? null,
                        'corridas'        => $registroOperativo->corridas ?? null,
                        'tipo'            => $registroOperativo->tipo ?? $tipoParaReemplazo,
                        'estatus'         => strtolower($estatusNuevo),
                        'motivo_estatus'  => "DESINCORPORADA / REEMPLAZADA POR ECO " . $ecoReemplazo . ($request->motivo ? " - " . strtoupper($request->motivo) : ""),
                        'momento'         => 'ENCIERRO',
                        'hora_encierro'   => $horaEncierroSaliente,
                        'fecha_historial' => $fechaHoyMexReemplazo,
                        'fecha_registro'  => Carbon::now(),
                        'created_at'      => Carbon::now(),
                        'updated_at'      => Carbon::now(),
                    ];
                    DB::table('historial_operativo')->insert(array_intersect_key($insertEncierroPlat, $histColsPlat));

                    // Replicar también en historial_operativo (INICIO) de la unidad de reemplazo si heredó relevo
                    if (!empty($registroOperativo->relevo_tarjeton) && isset($histColsPlat['relevo_tarjeton'])) {
                        try {
                            DB::transaction(function () use ($unidadReemplazo, $fechaHoyMexReemplazo, $registroOperativo, $histColsPlat) {
                                $updHistReemp = array_intersect_key([
                                    'relevo_tarjeton' => $registroOperativo->relevo_tarjeton,
                                    'relevo_conductor' => $registroOperativo->relevo_conductor ?? null,
                                    'relevo_hora' => $registroOperativo->relevo_hora ?? null,
                                    'updated_at' => Carbon::now(),
                                ], $histColsPlat);
                                DB::table('historial_operativo')
                                    ->where('unidad_id', $unidadReemplazo->id)
                                    ->where('fecha_historial', $fechaHoyMexReemplazo)
                                    ->where('momento', 'INICIO')
                                    ->update($updHistReemp);
                            });
                        } catch (\Throwable $th) {
                            Log::warning('Error replicando relevo en historial de unidad de reemplazo (Plataforma): ' . $th->getMessage());
                        }
                    }

                    DB::table('plataforma_movimientos')->insert([
                        'unidad_id'          => $unidadReemplazo->id,
                        'usuario_id'         => $usuarioId,
                        'tipo_movimiento'    => 'INCORPORACION',
                        'estatus_anterior'   => $estatusAnteriorReemplazo,
                        'estatus_nuevo'      => 'OPERACION',
                        'conductor_asignado' => $tarjetonReemplazo ?? $nombreConductorReemplazo,
                        'ruta_asignada'      => $rutaReemplazo,
                        'motivo'             => 'REEMPLAZO DE ECO ' . $numeroEco,
                        'created_at'         => Carbon::now(),
                        'updated_at'         => Carbon::now(),
                    ]);

                    BitacoraHelper::registrarCambio(
                        $unidadReemplazo->id,
                        'INCORPORACION',
                        'INCORPORACIÓN POR REEMPLAZO DE ECO ' . $numeroEco
                            . ' - CONDUCTOR: ' . ($nombreConductorReemplazo ?? 'SIN ASIGNAR')
                            . ', TARJETÓN: ' . ($tarjetonReemplazo ?? 'SIN ASIGNAR')
                            . ', RUTA: '      . ($rutaReemplazo ?? 'SIN RUTA')
                            . ', CORRIDA: '   . ($corridaReemplazo ?? 'SIN CORRIDA'),
                        $estatusAnteriorReemplazo,
                        'OPERACION'
                    );
                } // fin if reemplazo_activo

            } else if ($tipoMovimiento === 'ASIGNACION_CONDUCTOR') {
                if (!$registroOperativo) {
                    return response()->json(['error' => 'No hay registro operativo para esta unidad.'], 422);
                }
                $conductorNuevo = self::buscarConductorPorTarjeton($request->numero_tarjeton);
                if (!$conductorNuevo) {
                    return response()->json(['error' => 'Conductor no encontrado en el sistema.'], 404);
                }
                if ($conductorNuevo->estatus === 'inhabilitado') {
                    return response()->json(['error' => 'El conductor seleccionado está NO ASIGNADO por acumulación de faltas.'], 422);
                }
                $datosUpdate['numero_tarjeton'] = $conductorNuevo->tarjeton;
                $nombreCompletoAsig = trim(($conductorNuevo->nombres ?? '') . ' ' . ($conductorNuevo->apellidos ?? ''));
                if (empty($nombreCompletoAsig)) {
                    $nombreCompletoAsig = trim(($conductorNuevo->apellidos ?? '') . ' ' . ($conductorNuevo->nombres ?? ''));
                }
                $datosUpdate['nombre_conductor'] = $nombreCompletoAsig;

                DB::table('conductores')->where('id', $conductorNuevo->id)->update(['estado_servicio' => 'en_servicio']);
                $mensajeBitacora = "ASIGNACIÓN DE CONDUCTOR: " . $conductorNuevo->tarjeton . " - " . $nombreCompletoAsig . ($request->motivo ? " - MOTIVO: " . strtoupper($request->motivo) : "");

            } else if ($tipoMovimiento === 'RETIRO_CONDUCTOR') {
                if (!$registroOperativo) {
                    return response()->json(['error' => 'No hay registro operativo para esta unidad.'], 404);
                }

                // ─── Determinar conductor vigente ANTES de este cambio ───────────
                $fechaHoy = Carbon::now('America/Mexico_City')->toDateString();
                $horaActualStr = Carbon::now('America/Mexico_City')->format('H:i');

                // 1) Si el frontend envía explícitamente el tarjetón del conductor anterior:
                $tarjetonOriginal = null;
                if ($request->filled('tarjeton_conductor_anterior')) {
                    $tarjetonOriginal = trim((string)$request->tarjeton_conductor_anterior);
                } elseif ($request->filled('numero_tarjeton_anterior')) {
                    $tarjetonOriginal = trim((string)$request->numero_tarjeton_anterior);
                }

                // 2) Fallback si no viene explícito: evaluar último movimiento manual o registroOperativo
                if (empty($tarjetonOriginal)) {
                    $ultimoMovHoy = DB::table('plataforma_movimientos')
                        ->where('unidad_id', $unidadId)
                        ->whereDate('created_at', $fechaHoy)
                        ->whereIn('tipo_movimiento', ['RETIRO_CONDUCTOR', 'ASIGNACION_CONDUCTOR'])
                        ->orderBy('created_at', 'desc')
                        ->first();

                    if ($ultimoMovHoy && !empty($ultimoMovHoy->conductor_asignado)) {
                        $tarjetonOriginal = $ultimoMovHoy->conductor_asignado;
                    } else {
                        $tarjetonOriginal = $registroOperativo->numero_tarjeton;
                        if (!empty($registroOperativo->relevo_hora) && !empty($registroOperativo->relevo_tarjeton)) {
                            if ($horaActualStr >= $registroOperativo->relevo_hora) {
                                $tarjetonOriginal = $registroOperativo->relevo_tarjeton;
                            }
                        }
                    }
                }

                $conductorAnteriorRegistro = $tarjetonOriginal ?: $registroOperativo->numero_tarjeton;

                // ─── Buscar registro completo del conductor anterior en catálogo ──
                $conductorOriginal = null;
                $tarjetonCandidates = self::obtenerCandidatosTarjeton($tarjetonOriginal);
                if (!empty($tarjetonCandidates)) {
                    $conductorOriginal = Conductor::whereIn('tarjeton', $tarjetonCandidates)->first();
                }

                if (!$conductorOriginal && !empty($request->nombre_conductor_anterior)) {
                    $conductorOriginal = Conductor::whereRaw("TRIM(CONCAT(COALESCE(nombres,''), ' ', COALESCE(apellidos,''))) = ?", [trim($request->nombre_conductor_anterior)])
                        ->first();
                }

                if (!$conductorOriginal && !empty($registroOperativo->nombre_conductor)) {
                    $conductorOriginal = Conductor::whereRaw("TRIM(CONCAT(COALESCE(nombres,''), ' ', COALESCE(apellidos,''))) = ?", [trim($registroOperativo->nombre_conductor)])
                        ->first();
                }

                // ─── Procesar motivo del conductor original ───────────────────────
                $motivoRaw = trim((string)($request->motivo ?? ''));
                $motivoUpper = strtoupper($motivoRaw);
                $fueInhabilitado = false;
                $conductorInhabilitadoNombre = null;
                $nombreConductorOriginal = $conductorOriginal 
                    ? ($conductorOriginal->nombre ?? trim(($conductorOriginal->nombres ?? '') . ' ' . ($conductorOriginal->apellidos ?? ''))) 
                    : ($request->nombre_conductor_anterior ?? $registroOperativo->nombre_conductor ?? 'Conductor');

                if ($motivoUpper === 'RESERVA' || str_contains($motivoUpper, 'RESERVA')) {
                    // 1) MANDAR A RESERVA
                    if ($conductorOriginal) {
                        $conductorOriginal->estado_servicio = 'disponible';
                        $conductorOriginal->save();

                        $tarjPad = str_pad(ltrim(trim((string)$conductorOriginal->tarjeton), '0'), 4, '0', STR_PAD_LEFT);
                        if (Schema::hasTable('reservas_autorizadas')) {
                            DB::table('reservas_autorizadas')->updateOrInsert(
                                [
                                    'tarjeton' => $tarjPad,
                                    'fecha_operativa' => $fechaHoy,
                                ],
                                [
                                    'updated_at' => Carbon::now(),
                                    'created_at' => Carbon::now(),
                                ]
                            );
                        }

                        BitacoraConductorHelper::registrarAccion(
                            $conductorOriginal->id,
                            $conductorOriginal->tarjeton,
                            $nombreConductorOriginal,
                            'CAMBIO_A_RESERVA',
                            "Conductor enviado a reserva desde Mesa de Control al ser retirado/reemplazado de ECO{$numeroEcoPad}",
                            $request
                        );
                    } elseif (!empty($tarjetonCandidates)) {
                        DB::table('conductores')
                            ->whereIn('tarjeton', $tarjetonCandidates)
                            ->update(['estado_servicio' => 'disponible']);

                        if (Schema::hasTable('reservas_autorizadas')) {
                            $padCandidate = str_pad(ltrim(trim((string)$tarjetonOriginal), '0'), 4, '0', STR_PAD_LEFT);
                            DB::table('reservas_autorizadas')->updateOrInsert(
                                [
                                    'tarjeton' => $padCandidate,
                                    'fecha_operativa' => $fechaHoy,
                                ],
                                [
                                    'updated_at' => Carbon::now(),
                                    'created_at' => Carbon::now(),
                                ]
                            );
                        }
                    }

                } elseif ($motivoUpper === 'FALTA' || str_contains($motivoUpper, 'FALTA')) {
                    // 2) REGISTRAR FALTA EN KARDEX COMO EN EL MÓDULO DE PASTELES
                    if ($conductorOriginal) {
                        $rawDetalle = $conductorOriginal->faltas_detalle;
                        $detalle = [];
                        if (is_array($rawDetalle)) {
                            $detalle = $rawDetalle;
                        } elseif (is_string($rawDetalle) && !empty($rawDetalle)) {
                            $parsed = json_decode($rawDetalle, true);
                            if (is_array($parsed)) $detalle = $parsed;
                        }

                        $motivoFalta = "Inasistencia registrada por cambio de conductor en Mesa de Control (Unidad: ECO{$numeroEcoPad})";
                        $nuevaFalta = [
                            'id' => 'falta_' . time() . '_' . random_int(1000, 9999),
                            'fecha' => $fechaHoy,
                            'motivo' => $motivoFalta,
                            'estado' => 'pendiente',
                            'justificada' => false,
                        ];

                        $detalle[] = $nuevaFalta;
                        $conductorOriginal->faltas_detalle = $detalle;
                        $conductorOriginal->faltas = ((int)($conductorOriginal->faltas ?? 0)) + 1;

                        // Evaluar regla de 4 faltas en 30 días
                        $eval = $conductorOriginal->evaluarInhabilitacionFaltas();

                        $tarjPad = str_pad(trim((string)$conductorOriginal->tarjeton), 4, '0', STR_PAD_LEFT);
                        $tarjRaw = trim((string)$conductorOriginal->tarjeton);
                        $tarjClean = ltrim($tarjRaw, '0');
                        $tarjetonesBusqueda = array_values(array_unique(array_filter([$tarjRaw, $tarjPad, $tarjClean])));

                        if (!empty($eval['inhabilitado'])) {
                            $conductorOriginal->estatus = 'inhabilitado';
                            $conductorOriginal->estado_servicio = null;
                            $fueInhabilitado = true;
                            $conductorInhabilitadoNombre = $nombreConductorOriginal;

                            // Desvincular de otras unidades asignadas
                            if (Schema::hasTable('informacion_operativa')) {
                                DB::table('informacion_operativa')
                                    ->where('id', '!=', $registroOperativo->id)
                                    ->where(function($q) use ($tarjetonesBusqueda) {
                                        $q->whereIn('numero_tarjeton', $tarjetonesBusqueda)
                                          ->orWhereIn('relevo_tarjeton', $tarjetonesBusqueda);
                                    })
                                    ->update([
                                        'numero_tarjeton' => null,
                                        'nombre_conductor' => null,
                                        'relevo_tarjeton' => null,
                                        'relevo_conductor' => null,
                                        'relevo_hora' => null
                                    ]);
                            }
                        } else {
                            $conductorOriginal->estado_servicio = 'falta';

                            // Desvincular de reservas_autorizadas para hoy
                            if (Schema::hasTable('reservas_autorizadas')) {
                                DB::table('reservas_autorizadas')
                                    ->whereIn('tarjeton', $tarjetonesBusqueda)
                                    ->where('fecha_operativa', $fechaHoy)
                                    ->delete();
                            }
                        }

                        $conductorOriginal->save();

                        BitacoraConductorHelper::registrarAccion(
                            $conductorOriginal->id,
                            $conductorOriginal->tarjeton,
                            $nombreConductorOriginal,
                            'REGISTRO_FALTA',
                            "Inasistencia (Falta) registrada desde Mesa de Control en ECO{$numeroEcoPad}: {$motivoFalta}",
                            $request
                        );
                    } elseif (!empty($tarjetonCandidates)) {
                        DB::table('conductores')
                            ->whereIn('tarjeton', $tarjetonCandidates)
                            ->update(['estado_servicio' => 'falta']);

                        if (Schema::hasTable('reservas_autorizadas')) {
                            DB::table('reservas_autorizadas')
                                ->whereIn('tarjeton', $tarjetonCandidates)
                                ->where('fecha_operativa', $fechaHoy)
                                ->delete();
                        }
                    }

                } elseif ($motivoUpper === 'MANIOBRISTA') {
                    if ($conductorOriginal) {
                        $conductorOriginal->estado_servicio = 'maniobrista';
                        $conductorOriginal->save();

                        $tarjPad = str_pad(trim((string)$conductorOriginal->tarjeton), 4, '0', STR_PAD_LEFT);
                        $tarjRaw = trim((string)$conductorOriginal->tarjeton);
                        $tarjClean = ltrim($tarjRaw, '0');
                        $tarjetonesBusqueda = array_values(array_unique(array_filter([$tarjRaw, $tarjPad, $tarjClean])));

                        if (Schema::hasTable('reservas_autorizadas')) {
                            DB::table('reservas_autorizadas')
                                ->whereIn('tarjeton', $tarjetonesBusqueda)
                                ->where('fecha_operativa', $fechaHoy)
                                ->delete();
                        }

                        BitacoraConductorHelper::registrarAccion(
                            $conductorOriginal->id,
                            $conductorOriginal->tarjeton,
                            $nombreConductorOriginal,
                            'CAMBIO_A_MANIOBRISTA',
                            "Conductor asignado como maniobrista desde Mesa de Control (Unidad ECO{$numeroEcoPad})",
                            $request
                        );
                    } elseif (!empty($tarjetonCandidates)) {
                        DB::table('conductores')
                            ->whereIn('tarjeton', $tarjetonCandidates)
                            ->update(['estado_servicio' => 'maniobrista']);
                    }

                } else {
                    // OTROS MOTIVOS (PERMISO, ENFERMEDAD, OTRO)
                    $estadoAsignar = 'disponible';
                    if ($motivoUpper === 'PERMISO') {
                        $estadoAsignar = 'permiso';
                    } elseif ($motivoUpper === 'ENFERMEDAD') {
                        $estadoAsignar = 'incapacidad';
                    }

                    if ($conductorOriginal) {
                        $conductorOriginal->estado_servicio = $estadoAsignar;
                        $conductorOriginal->save();

                        $tarjPad = str_pad(trim((string)$conductorOriginal->tarjeton), 4, '0', STR_PAD_LEFT);
                        $tarjRaw = trim((string)$conductorOriginal->tarjeton);
                        $tarjClean = ltrim($tarjRaw, '0');
                        $tarjetonesBusqueda = array_values(array_unique(array_filter([$tarjRaw, $tarjPad, $tarjClean])));

                        if (Schema::hasTable('reservas_autorizadas')) {
                            DB::table('reservas_autorizadas')
                                ->whereIn('tarjeton', $tarjetonesBusqueda)
                                ->where('fecha_operativa', $fechaHoy)
                                ->delete();
                        }

                        BitacoraConductorHelper::registrarAccion(
                            $conductorOriginal->id,
                            $conductorOriginal->tarjeton,
                            $nombreConductorOriginal,
                            'RETIRO_CONDUCTOR',
                            "Conductor retirado desde Mesa de Control con motivo: {$motivoUpper} (ECO{$numeroEcoPad})",
                            $request
                        );
                    } elseif (!empty($tarjetonCandidates)) {
                        DB::table('conductores')
                            ->whereIn('tarjeton', $tarjetonCandidates)
                            ->update(['estado_servicio' => $estadoAsignar]);
                    }
                }

                // ─── 2) Actualizar registro con nuevo conductor (si hay reemplazo) ─
                if ($request->has('numero_tarjeton_nuevo') && $request->numero_tarjeton_nuevo) {
                    $tarjetonNuevo = trim($request->numero_tarjeton_nuevo);
                    $conductorNuevo = self::buscarConductorPorTarjeton($tarjetonNuevo);
                    if (!$conductorNuevo) {
                        return response()->json(['error' => 'Conductor de reemplazo no encontrado (Tarjetón: ' . $tarjetonNuevo . ').'], 404);
                    }
                    if ($conductorNuevo->estatus === 'inhabilitado') {
                        return response()->json(['error' => 'El conductor de reemplazo está NO ASIGNADO por acumulación de faltas.'], 422);
                    }
                    $datosUpdate['numero_tarjeton'] = $conductorNuevo->tarjeton;
                    $nombreCompleto = trim(($conductorNuevo->nombres ?? '') . ' ' . ($conductorNuevo->apellidos ?? ''));
                    if (empty($nombreCompleto)) {
                        $nombreCompleto = trim(($conductorNuevo->apellidos ?? '') . ' ' . ($conductorNuevo->nombres ?? ''));
                    }
                    $datosUpdate['nombre_conductor'] = $nombreCompleto;
                    DB::table('conductores')->where('id', $conductorNuevo->id)->update(['estado_servicio' => 'en_servicio']);
                    try {
                        DB::transaction(function () use ($conductorNuevo, $unidad, $registroOperativo) {
                            DespachoController::asignarAsistenciaConductorIndividual(
                                Conductor::find($conductorNuevo->id),
                                Carbon::now('America/Mexico_City')->toDateString(),
                                [
                                    'numero_eco' => $unidad->numero_eco ?? null,
                                    'ruta' => $registroOperativo->ruta ?? null,
                                    'hora_salida' => Carbon::now('America/Mexico_City')->format('H:i:s'),
                                    'es_relevo' => true,
                                    'motivo' => "Sustitución de conductor en Unidad " . ($unidad->numero_eco ?? '') . " (Ruta " . ($registroOperativo->ruta ?? '') . ")"
                                ]
                            );
                        });
                    } catch (\Throwable $th) {
                        Log::warning('Error registrando asistencia de conductor de reemplazo en Plataforma: ' . $th->getMessage());
                    }

                    // Si el conductor retirado era el relevo programado, limpiar los campos de relevo
                    if ($tarjetonOriginal && !empty($registroOperativo->relevo_tarjeton)) {
                        $cleanRel = ltrim(trim($registroOperativo->relevo_tarjeton), '0');
                        $cleanOrig = ltrim(trim($tarjetonOriginal), '0');
                        if ($cleanRel === $cleanOrig) {
                            $datosUpdate['relevo_tarjeton'] = null;
                            $datosUpdate['relevo_conductor'] = null;
                            $datosUpdate['relevo_hora'] = null;
                        }
                    }

                    $mensajeBitacora = "CAMBIO DE CONDUCTOR A: " . $conductorNuevo->tarjeton . " - " . $nombreCompleto . " - MOTIVO RETIRO ANTERIOR: " . $motivoUpper;
                } else {
                    $datosUpdate['mantenimiento_conductor'] = $registroOperativo->nombre_conductor ?? $registroOperativo->mantenimiento_conductor ?? null;
                    $datosUpdate['mantenimiento_tarjeton'] = $registroOperativo->numero_tarjeton ?? $registroOperativo->mantenimiento_tarjeton ?? null;
                    $datosUpdate['numero_tarjeton'] = null;
                    $datosUpdate['nombre_conductor'] = null;
                    $datosUpdate['relevo_tarjeton'] = null;
                    $datosUpdate['relevo_conductor'] = null;
                    $datosUpdate['relevo_hora'] = null;
                    $mensajeBitacora = "RETIRO DE CONDUCTOR: " . ($registroOperativo->numero_tarjeton ?? $registroOperativo->nombre_conductor ?? 'SIN TARJETÓN') . " - MOTIVO: " . $motivoUpper;
                }
            }

            // Sincronizar el cambio con informacion_operativa
            if ($registroOperativo && !empty($datosUpdate)) {
                foreach (['patio_norte', 'transporte_patio_norte', 'itinerario'] as $boolCol) {
                    if (array_key_exists($boolCol, $datosUpdate)) {
                        $val = filter_var($datosUpdate[$boolCol], FILTER_VALIDATE_BOOLEAN);
                        $datosUpdate[$boolCol] = $val ? 'true' : 'false';
                    }
                }
                DB::table('informacion_operativa')
                    ->where('id', $registroOperativo->id)
                    ->update($datosUpdate);
            } else if (!$registroOperativo && !empty($datosUpdate)) {
                Log::warning('No existe registro en informacion_operativa para esta unidad; solo se registrará el historial.', ['unidad_id' => $unidadId]);
            }

            // Registrar movimiento en plataforma_movimientos
            // Para RETIRO_CONDUCTOR, conductor_asignado = el nuevo conductor (puede ser NULL si solo retira)
            $conductorAsignadoFinal = null;
            if ($tipoMovimiento === 'RETIRO_CONDUCTOR') {
                // Si hay reemplazo, conductor_asignado ya se guardó en $datosUpdate['numero_tarjeton']
                $conductorAsignadoFinal = $datosUpdate['numero_tarjeton'] ?? null;
            } else if ($tipoMovimiento === 'DESINCORPORACION') {
                $conductorAsignadoFinal = null;
            } else {
                $conductorAsignadoFinal = $request->numero_tarjeton_nuevo ?? $request->numero_tarjeton ?? $request->conductor;
            }

            $rutaMovimientoFinal = $request->ruta;
            if ($tipoMovimiento === 'DESINCORPORACION') {
                $rutaMovimientoFinal = $registroOperativo->ruta ?? $datosUpdate['mantenimiento_ruta'] ?? null;
            }

            DB::table('plataforma_movimientos')->insert([
                'unidad_id'           => $unidadId,
                'usuario_id'          => $usuarioId,
                'tipo_movimiento'     => $tipoMovimiento,
                'estatus_anterior'    => $estatusAnterior,
                'estatus_nuevo'       => $estatusNuevo,
                'conductor_anterior'  => $conductorAnteriorRegistro ?? null,
                'conductor_asignado'  => $conductorAsignadoFinal,
                'ruta_asignada'       => $rutaMovimientoFinal,
                'motivo'              => $request->motivo,
                'created_at'          => Carbon::now(),
                'updated_at'          => Carbon::now()
            ]);

            // Registrar acción en la bitácora de cambios diaria
            BitacoraHelper::registrarCambio(
                $unidadId,
                $tipoMovimiento,
                $mensajeBitacora,
                $estatusAnterior,
                $estatusNuevo
            );

            DB::commit();
            SyncService::notifyChange();
            return response()->json([
                'status' => 'success',
                'message' => 'Movimiento registrado correctamente',
                'inhabilitado' => $fueInhabilitado ?? false,
                'conductor_inhabilitado_nombre' => $conductorInhabilitadoNombre ?? null,
                'total_faltas' => isset($conductorOriginal) ? (int)($conductorOriginal->faltas ?? 0) : null,
                'conductor_asignado_tarjeton' => $datosUpdate['numero_tarjeton'] ?? null,
                'conductor_asignado_nombre' => $datosUpdate['nombre_conductor'] ?? null,
            ]);

        } catch (\Exception $e) {
            DB::rollBack();
            Log::error('Error en PlataformaController@registrarMovimiento: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al registrar el movimiento',
                'detalle' => $e->getMessage(),
                'linea' => $e->getLine()
            ], 500);
        }
    }
}