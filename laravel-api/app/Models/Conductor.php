<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Conductor extends Model
{
    use HasFactory;

    protected $table = 'conductores';

    protected $appends = ['nombre', 'info_ventana_faltas'];

    public static function flushConductoresCache()
    {
        try {
            \Illuminate\Support\Facades\Cache::forget('conductores_index_json_1');
            \Illuminate\Support\Facades\Cache::forget('conductores_index_json_0');
            \Illuminate\Support\Facades\Cache::forget('conductores_base_records_all');
            \Illuminate\Support\Facades\Cache::forget('conductores_base_records_activos');
            \Illuminate\Support\Facades\Cache::forget('operadores_asignaciones_map');
        } catch (\Throwable $e) {
            // Ignorar errores de caché
        }
    }

    protected static function booted()
    {
        static::saved(function () {
            self::flushConductoresCache();
        });
        static::deleted(function () {
            self::flushConductoresCache();
        });
    }

    protected $fillable = [
        'nombres',
        'apellidos',
        'tarjeton',
        'tipo_tarjeton',
        'expedicion_tarjeton',
        'vencimiento_tarjeton',
        'estado_servicio',
        'estatus',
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
        'amonestaciones_detalle',
        'reconocimientos_detalle',
        'permisos_detalle',
        'permutas_detalle',
        'condicionamientos_medicos',
        'accidentes_siniestros_detalle',
        'faltas_detalle',
        'retardos_detalle',
        'descansos_detalle',
        'vacaciones_detalle',
        'incapacidades_detalle',
        'asistencias_detalle',
        'capacitaciones_detalle'
    ];

    protected $casts = [
        'amonestaciones_detalle' => 'array',
        'reconocimientos_detalle' => 'array',
        'permisos_detalle' => 'array',
        'permutas_detalle' => 'array',
        'accidentes_siniestros_detalle' => 'array',
        'faltas_detalle' => 'array',
        'retardos_detalle' => 'array',
        'descansos_detalle' => 'array',
        'vacaciones_detalle' => 'array',
        'incapacidades_detalle' => 'array',
        'asistencias_detalle' => 'array',
        'capacitaciones_detalle' => 'array',
    ];

    public function setTarjetonAttribute($value)
    {
        if (empty($value)) {
            $this->attributes['tarjeton'] = $value;
            return;
        }
        $parts = explode('_BAJA_', $value);
        $parts[0] = str_pad($parts[0], 4, '0', STR_PAD_LEFT);
        $this->attributes['tarjeton'] = implode('_BAJA_', $parts);
    }

    private function parseBoolValue($value): bool
    {
        if (is_bool($value)) {
            return $value;
        }
        if (is_int($value)) {
            return $value === 1;
        }
        if (is_string($value)) {
            $v = strtolower(trim($value));
            return in_array($v, ['1', 'true', 't', 'yes', 'on', 'si', 'sí'], true);
        }
        return false;
    }

    public function setValidacionRhDafAttribute($value)
    {
        // PostgreSQL + PDO::ATTR_EMULATE_PREPARES requiere literales 'true'/'false' en lugar de 1/0
        $this->attributes['validacion_rh_daf'] = $this->parseBoolValue($value) ? 'true' : 'false';
    }

    public function getValidacionRhDafAttribute($value): bool
    {
        return $this->parseBoolValue($value);
    }

    public function getNombreAttribute()
    {
        return trim("{$this->apellidos} {$this->nombres}");
    }

    protected $memoizedVentanaFaltas = null;

    public function limpiarMemoizedVentanaFaltas()
    {
        $this->memoizedVentanaFaltas = null;
    }

    public function evaluarInhabilitacionFaltas($forzarRecalculo = false)
    {
        if (!$forzarRecalculo && $this->memoizedVentanaFaltas !== null) {
            return $this->memoizedVentanaFaltas;
        }

        try {
            $rawDetalle = $this->faltas_detalle;
            $detalle = [];
            if (is_array($rawDetalle)) {
                $detalle = $rawDetalle;
            } elseif (is_string($rawDetalle) && !empty($rawDetalle)) {
                $parsed = json_decode($rawDetalle, true);
                if (is_array($parsed)) {
                    $detalle = $parsed;
                }
            }

            $faltasNoJustificadas = [];
            foreach ($detalle as $item) {
                if (!is_array($item)) continue;

                // Las incidencias convertidas o registradas como retardo no son faltas activas
                if (isset($item['estado']) && $item['estado'] === 'retardo') {
                    continue;
                }

                $esJustificada = isset($item['estado']) && $item['estado'] === 'justificada';
                if (isset($item['justificada']) && $item['justificada']) {
                    $esJustificada = true;
                }
                if (!$esJustificada) {
                    $fechaStr = $item['fecha'] ?? null;
                    if ($fechaStr && $fechaStr !== 'Fecha sin registrar') {
                        $timestamp = strtotime(substr((string)$fechaStr, 0, 10));
                        if ($timestamp !== false && $timestamp > 0) {
                            $faltasNoJustificadas[] = [
                                'item' => $item,
                                'fecha' => date('Y-m-d', $timestamp),
                                'timestamp' => strtotime(date('Y-m-d', $timestamp)),
                            ];
                        }
                    } else {
                        // Si no tiene fecha bien definida pero existe como falta no justificada, asumir hoy o fecha de creación
                        $createdAtTs = null;
                        if (!empty($this->created_at)) {
                            if ($this->created_at instanceof \DateTimeInterface) {
                                $createdAtTs = strtotime($this->created_at->format('Y-m-d'));
                            } elseif (is_string($this->created_at)) {
                                $createdAtTs = strtotime(substr($this->created_at, 0, 10));
                            }
                        }
                        $ts = ($createdAtTs && $createdAtTs > 0) ? $createdAtTs : strtotime(date('Y-m-d'));
                        $faltasNoJustificadas[] = [
                            'item' => $item,
                            'fecha' => date('Y-m-d', $ts),
                            'timestamp' => $ts,
                        ];
                    }
                }
            }

            // Deduplicar faltas no justificadas por fecha única (un operador solo puede tener una falta por día calendario)
            $fechasVistas = [];
            $faltasNoJustificadasUnicas = [];
            foreach ($faltasNoJustificadas as $f) {
                $fFecha = $f['fecha'];
                if (isset($fechasVistas[$fFecha])) {
                    continue;
                }
                $fechasVistas[$fFecha] = true;
                $faltasNoJustificadasUnicas[] = $f;
            }
            $faltasNoJustificadas = $faltasNoJustificadasUnicas;

            usort($faltasNoJustificadas, function ($a, $b) {
                return $a['timestamp'] <=> $b['timestamp'];
            });

            if (empty($faltasNoJustificadas)) {
                return [
                    'inhabilitado' => false,
                    'faltas_ventana_activa' => 0,
                    'ventana_inicio' => null,
                    'ventana_fin' => null,
                    'dias_restantes_ventana' => 0,
                ];
            }

            $inhabilitado = false;
            $ventanaInicio = null;
            $ventanaFin = null;
            $faltasEnVentana = [];
            $todayTimestamp = strtotime(date('Y-m-d'));

            $i = 0;
            $total = count($faltasNoJustificadas);

            while ($i < $total) {
                $inicioTs = $faltasNoJustificadas[$i]['timestamp'];
                $finTs = strtotime('+30 days', $inicioTs);

                $currentVentanaFaltas = [];
                while ($i < $total && $faltasNoJustificadas[$i]['timestamp'] <= $finTs) {
                    $currentVentanaFaltas[] = $faltasNoJustificadas[$i];
                    $i++;
                }

                $countInVentana = count($currentVentanaFaltas);
                $ventanaInicio = date('Y-m-d', $inicioTs);
                $ventanaFin = date('Y-m-d', $finTs);
                $faltasEnVentana = $currentVentanaFaltas;

                if ($countInVentana >= 4) {
                    $inhabilitado = true;
                    break;
                }
            }

            $faltasVentanaCount = count($faltasEnVentana);

            if (!$inhabilitado && $ventanaFin && strtotime($ventanaFin) < $todayTimestamp) {
                $faltasVentanaCount = 0;
                $diasRestantes = 0;
            } else {
                $diasRestantes = $ventanaFin ? max(0, (int)ceil((strtotime($ventanaFin) - $todayTimestamp) / 86400)) : 0;
            }

            return $this->memoizedVentanaFaltas = [
                'inhabilitado' => $inhabilitado,
                'faltas_ventana_activa' => $faltasVentanaCount,
                'ventana_inicio' => $ventanaInicio,
                'ventana_fin' => $ventanaFin,
                'dias_restantes_ventana' => $diasRestantes,
            ];
        } catch (\Throwable $th) {
            return $this->memoizedVentanaFaltas = [
                'inhabilitado' => false,
                'faltas_ventana_activa' => 0,
                'ventana_inicio' => null,
                'ventana_fin' => null,
                'dias_restantes_ventana' => 0,
            ];
        }
    }

    public function getInfoVentanaFaltasAttribute()
    {
        return $this->evaluarInhabilitacionFaltas();
    }
}
