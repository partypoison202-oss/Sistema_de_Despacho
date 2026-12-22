<?php

namespace App\Http\Controllers\API;

use App\Http\Controllers\Controller;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class AtencionMedicaController extends Controller
{
    private static $tablesChecked = false;

    private const ESTATUS_VALIDOS = ['EN_CONTROL', 'SIN_CONTROL'];

    private function ensureTablesExist(): void
    {
        if (self::$tablesChecked) {
            return;
        }
        self::$tablesChecked = true;

        try {
            if (!Schema::hasTable('atencion_medica_pacientes')) {
                Schema::create('atencion_medica_pacientes', function (Blueprint $table) {
                    $table->id();
                    $table->unsignedBigInteger('conductor_id')->unique();
                    $table->string('estatus_control', 30)->default('EN_CONTROL')->index();
                    $table->boolean('valoracion_periodica')->default(false);
                    $table->date('fecha_valoracion_periodica')->nullable();
                    $table->boolean('valoracion_anual')->default(false);
                    $table->date('fecha_valoracion_anual')->nullable();
                    $table->text('vehiculos_restringidos')->nullable();
                    $table->text('restricciones_medicas')->nullable();
                    $table->string('registrado_por', 150)->nullable();
                    $table->unsignedBigInteger('registrado_por_id')->nullable();
                    $table->timestamps();
                });
            } else {
                Schema::table('atencion_medica_pacientes', function (Blueprint $table) {
                    if (!Schema::hasColumn('atencion_medica_pacientes', 'valoracion_periodica')) {
                        $table->boolean('valoracion_periodica')->default(false);
                    }
                    if (!Schema::hasColumn('atencion_medica_pacientes', 'fecha_valoracion_periodica')) {
                        $table->date('fecha_valoracion_periodica')->nullable();
                    }
                    if (!Schema::hasColumn('atencion_medica_pacientes', 'valoracion_anual')) {
                        $table->boolean('valoracion_anual')->default(false);
                    }
                    if (!Schema::hasColumn('atencion_medica_pacientes', 'fecha_valoracion_anual')) {
                        $table->date('fecha_valoracion_anual')->nullable();
                    }
                    if (!Schema::hasColumn('atencion_medica_pacientes', 'vehiculos_restringidos')) {
                        $table->text('vehiculos_restringidos')->nullable();
                    }
                });
            }

            if (!Schema::hasTable('atencion_medica_seguimientos')) {
                Schema::create('atencion_medica_seguimientos', function (Blueprint $table) {
                    $table->id();
                    $table->unsignedBigInteger('paciente_id')->index();
                    $table->date('fecha_registro')->index();
                    $table->string('tipo_valoracion', 60)->default('VALORACION_PERIODICA');
                    $table->string('estatus_control', 30)->default('EN_CONTROL');
                    $table->text('nota_evolucion');
                    $table->string('registrado_por', 150)->nullable();
                    $table->unsignedBigInteger('registrado_por_id')->nullable();
                    $table->timestamps();
                });
            }

            if (!Schema::hasTable('atencion_medica_citas')) {
                Schema::create('atencion_medica_citas', function (Blueprint $table) {
                    $table->id();
                    $table->unsignedBigInteger('paciente_id')->index();
                    $table->date('fecha_cita')->index();
                    $table->string('hora_cita', 20)->nullable();
                    $table->string('motivo', 255)->nullable();
                    $table->string('estatus_cita', 30)->default('PROGRAMADA');
                    $table->text('notas')->nullable();
                    $table->string('registrado_por', 150)->nullable();
                    $table->unsignedBigInteger('registrado_por_id')->nullable();
                    $table->timestamps();
                });
            }
        } catch (\Throwable $e) {
            \Log::warning('AtencionMedicaController::ensureTablesExist: ' . $e->getMessage());
        }
    }

    private function formatearNombreTitulo(?string $nombre): ?string
    {
        if (!$nombre) {
            return null;
        }
        $texto = preg_replace('/\s+/', ' ', trim($nombre));
        if ($texto === '') {
            return null;
        }
        return mb_convert_case(mb_strtolower($texto, 'UTF-8'), MB_CASE_TITLE, 'UTF-8');
    }

    private function decodificarVehiculos(?string $raw): array
    {
        if (!$raw) {
            return [];
        }
        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            return [];
        }
        return array_values(array_unique(array_filter(array_map(
            fn ($v) => strtoupper(trim((string) $v)),
            $decoded
        ))));
    }

    private function formatearPaciente(object $row): array
    {
        $tarjetonLimpio = explode('_BAJA_', (string) ($row->tarjeton ?? ''))[0];
        $nombreFull = trim(($row->apellidos ?? '') . ' ' . ($row->nombres ?? ''));
        $estatusControl = strtoupper(trim((string) ($row->estatus_control ?? 'EN_CONTROL')));
        if (!in_array($estatusControl, self::ESTATUS_VALIDOS, true)) {
            $estatusControl = 'EN_CONTROL';
        }

        return [
            'id' => (int) $row->id,
            'conductor_id' => (int) $row->conductor_id,
            'tarjeton' => $tarjetonLimpio,
            'nombre' => $this->formatearNombreTitulo($nombreFull) ?? 'Sin nombre',
            'estatus_operador' => $row->estatus_operador ?? 'activo',
            'tipo_tarjeton' => $row->tipo_tarjeton ?? null,
            'observaciones_generales' => trim((string) ($row->observaciones ?? '')),
            'estatus_control' => $estatusControl,
            'estatus_control_label' => $estatusControl === 'SIN_CONTROL' ? 'Sin control' : 'En control',
            'valoracion_periodica' => (bool) ($row->valoracion_periodica ?? false),
            'fecha_valoracion_periodica' => $row->fecha_valoracion_periodica ? (string) $row->fecha_valoracion_periodica : '',
            'valoracion_anual' => (bool) ($row->valoracion_anual ?? false),
            'fecha_valoracion_anual' => $row->fecha_valoracion_anual ? (string) $row->fecha_valoracion_anual : '',
            'vehiculos_restringidos' => $this->decodificarVehiculos($row->vehiculos_restringidos ?? null),
            'restricciones_medicas' => trim((string) ($row->restricciones_medicas ?? '')),
            'registrado_por' => $row->registrado_por ?? null,
            'updated_at' => $row->updated_at ? (string) $row->updated_at : null,
        ];
    }

    public function catalogos()
    {
        try {
            $this->ensureTablesExist();

            $yaPacientes = DB::table('atencion_medica_pacientes')
                ->pluck('conductor_id')
                ->map(fn ($id) => (int) $id)
                ->all();
            $yaMap = array_flip($yaPacientes);

            $conductores = [];
            if (Schema::hasTable('conductores')) {
                $conductores = DB::table('conductores')
                    ->select('id', 'tarjeton', 'nombres', 'apellidos', 'estatus', 'tipo_tarjeton')
                    ->orderBy('tarjeton')
                    ->get()
                    ->map(function ($c) use ($yaMap) {
                        $tarjetonLimpio = explode('_BAJA_', (string) ($c->tarjeton ?? ''))[0];
                        $nombreFull = trim(($c->apellidos ?? '') . ' ' . ($c->nombres ?? ''));
                        return [
                            'id' => (int) $c->id,
                            'tarjeton' => $tarjetonLimpio,
                            'nombre' => $this->formatearNombreTitulo($nombreFull) ?? 'Sin nombre',
                            'estatus' => $c->estatus ?? 'activo',
                            'tipo_tarjeton' => $c->tipo_tarjeton ?? null,
                            'es_paciente' => isset($yaMap[(int) $c->id]),
                        ];
                    })
                    ->values()
                    ->all();
            }

            return response()->json([
                'conductores' => $conductores,
            ], 200);
        } catch (\Throwable $e) {
            \Log::error('Error en AtencionMedicaController::catalogos: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al obtener catálogo de conductores',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    public function index(Request $request)
    {
        try {
            $this->ensureTablesExist();

            $rows = DB::table('atencion_medica_pacientes as p')
                ->join('conductores as c', 'p.conductor_id', '=', 'c.id')
                ->select(
                    'p.id',
                    'p.conductor_id',
                    'p.estatus_control',
                    'p.valoracion_periodica',
                    'p.fecha_valoracion_periodica',
                    'p.valoracion_anual',
                    'p.fecha_valoracion_anual',
                    'p.vehiculos_restringidos',
                    'p.restricciones_medicas',
                    'p.registrado_por',
                    'p.updated_at',
                    'c.tarjeton',
                    'c.nombres',
                    'c.apellidos',
                    'c.estatus as estatus_operador',
                    'c.tipo_tarjeton',
                    'c.observaciones'
                )
                ->orderBy('c.apellidos')
                ->orderBy('c.nombres')
                ->get();

            $pacientes = $rows->map(fn ($r) => $this->formatearPaciente($r))->values()->all();

            $enControl = 0;
            $sinControl = 0;
            foreach ($pacientes as $p) {
                if ($p['estatus_control'] === 'SIN_CONTROL') {
                    $sinControl++;
                } else {
                    $enControl++;
                }
            }

            return response()->json([
                'pacientes' => $pacientes,
                'resumen' => [
                    'total' => count($pacientes),
                    'en_control' => $enControl,
                    'sin_control' => $sinControl,
                ],
            ], 200);
        } catch (\Throwable $e) {
            \Log::error('Error en AtencionMedicaController::index: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al consultar pacientes de atención médica',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    public function storePaciente(Request $request)
    {
        try {
            $this->ensureTablesExist();

            $validated = $request->validate([
                'conductor_id' => 'required|integer|exists:conductores,id',
                'estatus_control' => 'nullable|string|in:' . implode(',', self::ESTATUS_VALIDOS),
                'valoracion_periodica' => 'nullable|boolean',
                'fecha_valoracion_periodica' => 'nullable|date',
                'valoracion_anual' => 'nullable|boolean',
                'fecha_valoracion_anual' => 'nullable|date',
                'vehiculos_restringidos' => 'nullable|array',
                'vehiculos_restringidos.*' => 'string|max:50',
                'restricciones_medicas' => 'nullable|string',
            ]);

            $existe = DB::table('atencion_medica_pacientes')
                ->where('conductor_id', $validated['conductor_id'])
                ->first();

            if ($existe) {
                return response()->json([
                    'error' => 'Este operador ya está registrado como paciente.',
                ], 422);
            }

            $user = $request->user();
            $registradoPor = $this->formatearNombreTitulo($user->nombre_completo ?? $user->name ?? 'Sistema');

            $id = DB::table('atencion_medica_pacientes')->insertGetId([
                'conductor_id' => (int) $validated['conductor_id'],
                'estatus_control' => $validated['estatus_control'] ?? 'EN_CONTROL',
                'valoracion_periodica' => (bool) ($validated['valoracion_periodica'] ?? false),
                'fecha_valoracion_periodica' => !empty($validated['fecha_valoracion_periodica'])
                    ? $validated['fecha_valoracion_periodica']
                    : null,
                'valoracion_anual' => (bool) ($validated['valoracion_anual'] ?? false),
                'fecha_valoracion_anual' => !empty($validated['fecha_valoracion_anual'])
                    ? $validated['fecha_valoracion_anual']
                    : null,
                'vehiculos_restringidos' => !empty($validated['vehiculos_restringidos'])
                    ? json_encode(array_values(array_unique(array_map(
                        fn ($v) => strtoupper(trim((string) $v)),
                        $validated['vehiculos_restringidos']
                    ))), JSON_UNESCAPED_UNICODE)
                    : null,
                'restricciones_medicas' => isset($validated['restricciones_medicas'])
                    ? (trim((string) $validated['restricciones_medicas']) ?: null)
                    : null,
                'registrado_por' => $registradoPor,
                'registrado_por_id' => $user->id ?? null,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            $row = DB::table('atencion_medica_pacientes as p')
                ->join('conductores as c', 'p.conductor_id', '=', 'c.id')
                ->select(
                    'p.id',
                    'p.conductor_id',
                    'p.estatus_control',
                    'p.valoracion_periodica',
                    'p.fecha_valoracion_periodica',
                    'p.valoracion_anual',
                    'p.fecha_valoracion_anual',
                    'p.vehiculos_restringidos',
                    'p.restricciones_medicas',
                    'p.registrado_por',
                    'p.updated_at',
                    'c.tarjeton',
                    'c.nombres',
                    'c.apellidos',
                    'c.estatus as estatus_operador',
                    'c.tipo_tarjeton',
                    'c.observaciones'
                )
                ->where('p.id', $id)
                ->first();

            return response()->json([
                'message' => 'Paciente agregado correctamente.',
                'paciente' => $this->formatearPaciente($row),
            ], 201);
        } catch (\Illuminate\Validation\ValidationException $e) {
            return response()->json([
                'error' => 'Datos inválidos',
                'errors' => $e->errors(),
            ], 422);
        } catch (\Throwable $e) {
            \Log::error('Error en AtencionMedicaController::storePaciente: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al agregar paciente',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    public function updatePaciente(Request $request, $id)
    {
        try {
            $this->ensureTablesExist();

            $existe = DB::table('atencion_medica_pacientes')->where('id', $id)->first();
            if (!$existe) {
                return response()->json(['error' => 'Paciente no encontrado.'], 404);
            }

            $validated = $request->validate([
                'estatus_control' => 'sometimes|required|string|in:' . implode(',', self::ESTATUS_VALIDOS),
                'valoracion_periodica' => 'sometimes|boolean',
                'fecha_valoracion_periodica' => 'nullable|date',
                'valoracion_anual' => 'sometimes|boolean',
                'fecha_valoracion_anual' => 'nullable|date',
                'vehiculos_restringidos' => 'nullable|array',
                'vehiculos_restringidos.*' => 'string|max:50',
                'restricciones_medicas' => 'nullable|string',
            ]);

            $datos = [
                'updated_at' => now(),
            ];
            if (array_key_exists('estatus_control', $validated)) {
                $datos['estatus_control'] = $validated['estatus_control'];
            }
            if ($request->has('valoracion_periodica')) {
                $datos['valoracion_periodica'] = (bool) $validated['valoracion_periodica'];
            }
            if ($request->has('fecha_valoracion_periodica')) {
                $datos['fecha_valoracion_periodica'] = !empty($validated['fecha_valoracion_periodica'])
                    ? $validated['fecha_valoracion_periodica']
                    : null;
            }
            if ($request->has('valoracion_anual')) {
                $datos['valoracion_anual'] = (bool) $validated['valoracion_anual'];
            }
            if ($request->has('fecha_valoracion_anual')) {
                $datos['fecha_valoracion_anual'] = !empty($validated['fecha_valoracion_anual'])
                    ? $validated['fecha_valoracion_anual']
                    : null;
            }
            if ($request->has('vehiculos_restringidos')) {
                $arrVeh = array_values(array_unique(array_filter(array_map(
                    fn ($v) => strtoupper(trim((string) $v)),
                    is_array($validated['vehiculos_restringidos'] ?? null) ? $validated['vehiculos_restringidos'] : []
                ))));
                $datos['vehiculos_restringidos'] = !empty($arrVeh) ? json_encode($arrVeh, JSON_UNESCAPED_UNICODE) : null;
            }
            if ($request->has('restricciones_medicas')) {
                $texto = trim((string) ($validated['restricciones_medicas'] ?? ''));
                $datos['restricciones_medicas'] = $texto !== '' ? $texto : null;
            }

            DB::table('atencion_medica_pacientes')->where('id', $id)->update($datos);

            $row = DB::table('atencion_medica_pacientes as p')
                ->join('conductores as c', 'p.conductor_id', '=', 'c.id')
                ->select(
                    'p.id',
                    'p.conductor_id',
                    'p.estatus_control',
                    'p.valoracion_periodica',
                    'p.fecha_valoracion_periodica',
                    'p.valoracion_anual',
                    'p.fecha_valoracion_anual',
                    'p.vehiculos_restringidos',
                    'p.restricciones_medicas',
                    'p.registrado_por',
                    'p.updated_at',
                    'c.tarjeton',
                    'c.nombres',
                    'c.apellidos',
                    'c.estatus as estatus_operador',
                    'c.tipo_tarjeton',
                    'c.observaciones'
                )
                ->where('p.id', $id)
                ->first();

            return response()->json([
                'message' => 'Expediente médico actualizado.',
                'paciente' => $this->formatearPaciente($row),
            ], 200);
        } catch (\Illuminate\Validation\ValidationException $e) {
            return response()->json([
                'error' => 'Datos inválidos',
                'errors' => $e->errors(),
            ], 422);
        } catch (\Throwable $e) {
            \Log::error('Error en AtencionMedicaController::updatePaciente: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al actualizar paciente',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    public function destroyPaciente($id)
    {
        try {
            $this->ensureTablesExist();

            $deleted = DB::table('atencion_medica_pacientes')->where('id', $id)->delete();
            if (!$deleted) {
                return response()->json(['error' => 'Paciente no encontrado.'], 404);
            }

            if (Schema::hasTable('atencion_medica_seguimientos')) {
                DB::table('atencion_medica_seguimientos')->where('paciente_id', $id)->delete();
            }
            if (Schema::hasTable('atencion_medica_citas')) {
                DB::table('atencion_medica_citas')->where('paciente_id', $id)->delete();
            }

            return response()->json([
                'message' => 'Operador retirado de la lista de pacientes.',
            ], 200);
        } catch (\Throwable $e) {
            \Log::error('Error en AtencionMedicaController::destroyPaciente: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al quitar paciente',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    public function indexSeguimientos($id)
    {
        try {
            $this->ensureTablesExist();

            $paciente = DB::table('atencion_medica_pacientes')->where('id', $id)->first();
            if (!$paciente) {
                return response()->json(['error' => 'Paciente no encontrado.'], 404);
            }

            $etiquetas = [
                'VALORACION_PERIODICA' => 'Valoración periódica (En buen control / controlado)',
                'VALORACION_ANUAL' => 'Valoración anual',
                'SEGUIMIENTO' => 'Seguimiento de evolución',
            ];

            $seguimientos = DB::table('atencion_medica_seguimientos')
                ->where('paciente_id', $id)
                ->orderBy('fecha_registro', 'desc')
                ->orderBy('id', 'desc')
                ->get()
                ->map(function ($s) use ($etiquetas) {
                    $tipo = strtoupper(trim((string) ($s->tipo_valoracion ?? 'SEGUIMIENTO')));
                    $estatus = strtoupper(trim((string) ($s->estatus_control ?? 'EN_CONTROL')));
                    return [
                        'id' => (int) $s->id,
                        'paciente_id' => (int) $s->paciente_id,
                        'fecha_registro' => (string) $s->fecha_registro,
                        'tipo_valoracion' => $tipo,
                        'tipo_valoracion_label' => $etiquetas[$tipo] ?? $tipo,
                        'estatus_control' => $estatus,
                        'estatus_control_label' => $estatus === 'SIN_CONTROL' ? 'Sin control' : 'En control',
                        'nota_evolucion' => (string) $s->nota_evolucion,
                        'registrado_por' => $s->registrado_por,
                        'created_at' => $s->created_at ? (string) $s->created_at : null,
                    ];
                })
                ->values()
                ->all();

            return response()->json([
                'seguimientos' => $seguimientos,
            ], 200);
        } catch (\Throwable $e) {
            \Log::error('Error en AtencionMedicaController::indexSeguimientos: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al consultar historial de monitoreo',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    public function storeSeguimiento(Request $request, $id)
    {
        try {
            $this->ensureTablesExist();

            $paciente = DB::table('atencion_medica_pacientes')->where('id', $id)->first();
            if (!$paciente) {
                return response()->json(['error' => 'Paciente no encontrado.'], 404);
            }

            $validated = $request->validate([
                'fecha_registro' => 'required|date',
                'tipo_valoracion' => 'required|string|in:VALORACION_PERIODICA,VALORACION_ANUAL,SEGUIMIENTO',
                'estatus_control' => 'required|string|in:' . implode(',', self::ESTATUS_VALIDOS),
                'nota_evolucion' => 'required|string|min:3',
            ]);

            $user = $request->user();
            $registradoPor = $this->formatearNombreTitulo($user->nombre_completo ?? $user->name ?? 'Sistema');

            $segId = DB::table('atencion_medica_seguimientos')->insertGetId([
                'paciente_id' => (int) $id,
                'fecha_registro' => $validated['fecha_registro'],
                'tipo_valoracion' => $validated['tipo_valoracion'],
                'estatus_control' => $validated['estatus_control'],
                'nota_evolucion' => trim($validated['nota_evolucion']),
                'registrado_por' => $registradoPor,
                'registrado_por_id' => $user->id ?? null,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            // Actualizar estatus actual del paciente con base en esta valoración
            $actualizacionPaciente = [
                'estatus_control' => $validated['estatus_control'],
                'updated_at' => now(),
            ];
            if ($validated['tipo_valoracion'] === 'VALORACION_PERIODICA') {
                $actualizacionPaciente['valoracion_periodica'] = true;
                $actualizacionPaciente['fecha_valoracion_periodica'] = $validated['fecha_registro'];
            } elseif ($validated['tipo_valoracion'] === 'VALORACION_ANUAL') {
                $actualizacionPaciente['valoracion_anual'] = true;
                $actualizacionPaciente['fecha_valoracion_anual'] = $validated['fecha_registro'];
            }

            DB::table('atencion_medica_pacientes')
                ->where('id', $id)
                ->update($actualizacionPaciente);

            return response()->json([
                'message' => 'Avance registrado en el monitoreo del paciente.',
                'id' => $segId,
            ], 201);
        } catch (\Illuminate\Validation\ValidationException $e) {
            return response()->json([
                'error' => 'Datos inválidos',
                'errors' => $e->errors(),
            ], 422);
        } catch (\Throwable $e) {
            \Log::error('Error en AtencionMedicaController::storeSeguimiento: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al registrar seguimiento médico',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    public function destroySeguimiento($id)
    {
        try {
            $this->ensureTablesExist();

            $deleted = DB::table('atencion_medica_seguimientos')->where('id', $id)->delete();
            if (!$deleted) {
                return response()->json(['error' => 'Registro de monitoreo no encontrado.'], 404);
            }

            return response()->json([
                'message' => 'Registro de monitoreo eliminado.',
            ], 200);
        } catch (\Throwable $e) {
            \Log::error('Error en AtencionMedicaController::destroySeguimiento: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al eliminar registro de monitoreo',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    public function indexCitas(Request $request)
    {
        try {
            $this->ensureTablesExist();

            $query = DB::table('atencion_medica_citas as ci')
                ->join('atencion_medica_pacientes as p', 'ci.paciente_id', '=', 'p.id')
                ->join('conductores as c', 'p.conductor_id', '=', 'c.id')
                ->select(
                    'ci.id',
                    'ci.paciente_id',
                    'ci.fecha_cita',
                    'ci.hora_cita',
                    'ci.motivo',
                    'ci.estatus_cita',
                    'ci.notas',
                    'ci.registrado_por',
                    'c.tarjeton',
                    'c.nombres',
                    'c.apellidos',
                    'p.estatus_control'
                )
                ->orderBy('ci.fecha_cita', 'desc')
                ->orderBy('ci.hora_cita', 'desc')
                ->orderBy('ci.id', 'desc');

            if ($request->filled('paciente_id')) {
                $query->where('ci.paciente_id', (int) $request->paciente_id);
            }

            $etiquetasCita = [
                'PROGRAMADA' => 'Programada',
                'ASISTIO' => 'Asistió',
                'NO_ASISTIO' => 'No asistió',
                'CANCELADA' => 'Cancelada',
            ];

            $citas = $query->get()->map(function ($row) use ($etiquetasCita) {
                $tarjetonLimpio = explode('_BAJA_', (string) ($row->tarjeton ?? ''))[0];
                $nombreFull = trim(($row->apellidos ?? '') . ' ' . ($row->nombres ?? ''));
                $estatusCita = strtoupper(trim((string) ($row->estatus_cita ?? 'PROGRAMADA')));
                return [
                    'id' => (int) $row->id,
                    'paciente_id' => (int) $row->paciente_id,
                    'tarjeton' => $tarjetonLimpio,
                    'paciente_nombre' => $this->formatearNombreTitulo($nombreFull) ?? 'Sin nombre',
                    'fecha_cita' => (string) $row->fecha_cita,
                    'hora_cita' => $row->hora_cita ? (string) $row->hora_cita : '',
                    'motivo' => trim((string) ($row->motivo ?? '')),
                    'estatus_cita' => $estatusCita,
                    'estatus_cita_label' => $etiquetasCita[$estatusCita] ?? $estatusCita,
                    'notas' => trim((string) ($row->notas ?? '')),
                    'registrado_por' => $row->registrado_por,
                ];
            })->values()->all();

            return response()->json([
                'citas' => $citas,
            ], 200);
        } catch (\Throwable $e) {
            \Log::error('Error en AtencionMedicaController::indexCitas: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al consultar citas médicas',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    public function storeCita(Request $request)
    {
        try {
            $this->ensureTablesExist();

            $validated = $request->validate([
                'paciente_id' => 'required|integer|exists:atencion_medica_pacientes,id',
                'fecha_cita' => 'required|date',
                'hora_cita' => 'nullable|string|max:20',
                'motivo' => 'nullable|string|max:255',
                'notas' => 'nullable|string',
            ]);

            $user = $request->user();
            $registradoPor = $this->formatearNombreTitulo($user->nombre_completo ?? $user->name ?? 'Sistema');

            $id = DB::table('atencion_medica_citas')->insertGetId([
                'paciente_id' => (int) $validated['paciente_id'],
                'fecha_cita' => $validated['fecha_cita'],
                'hora_cita' => !empty($validated['hora_cita']) ? trim((string) $validated['hora_cita']) : null,
                'motivo' => !empty($validated['motivo']) ? trim((string) $validated['motivo']) : null,
                'estatus_cita' => 'PROGRAMADA',
                'notas' => !empty($validated['notas']) ? trim((string) $validated['notas']) : null,
                'registrado_por' => $registradoPor,
                'registrado_por_id' => $user->id ?? null,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            return response()->json([
                'message' => 'Cita médica registrada correctamente.',
                'id' => $id,
            ], 201);
        } catch (\Illuminate\Validation\ValidationException $e) {
            return response()->json([
                'error' => 'Datos inválidos',
                'errors' => $e->errors(),
            ], 422);
        } catch (\Throwable $e) {
            \Log::error('Error en AtencionMedicaController::storeCita: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al registrar cita médica',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    public function updateCita(Request $request, $id)
    {
        try {
            $this->ensureTablesExist();

            $existe = DB::table('atencion_medica_citas')->where('id', $id)->first();
            if (!$existe) {
                return response()->json(['error' => 'Cita no encontrada.'], 404);
            }

            $validated = $request->validate([
                'estatus_cita' => 'sometimes|required|string|in:PROGRAMADA,ASISTIO,NO_ASISTIO,CANCELADA',
                'fecha_cita' => 'sometimes|required|date',
                'hora_cita' => 'nullable|string|max:20',
                'motivo' => 'nullable|string|max:255',
                'notas' => 'nullable|string',
            ]);

            $datos = ['updated_at' => now()];
            if (array_key_exists('estatus_cita', $validated)) {
                $datos['estatus_cita'] = $validated['estatus_cita'];
            }
            if (array_key_exists('fecha_cita', $validated)) {
                $datos['fecha_cita'] = $validated['fecha_cita'];
            }
            if ($request->has('hora_cita')) {
                $datos['hora_cita'] = !empty($validated['hora_cita']) ? trim((string) $validated['hora_cita']) : null;
            }
            if ($request->has('motivo')) {
                $datos['motivo'] = !empty($validated['motivo']) ? trim((string) $validated['motivo']) : null;
            }
            if ($request->has('notas')) {
                $datos['notas'] = !empty($validated['notas']) ? trim((string) $validated['notas']) : null;
            }

            DB::table('atencion_medica_citas')->where('id', $id)->update($datos);

            return response()->json([
                'message' => 'Cita actualizada.',
            ], 200);
        } catch (\Illuminate\Validation\ValidationException $e) {
            return response()->json([
                'error' => 'Datos inválidos',
                'errors' => $e->errors(),
            ], 422);
        } catch (\Throwable $e) {
            \Log::error('Error en AtencionMedicaController::updateCita: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al actualizar cita médica',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    public function destroyCita($id)
    {
        try {
            $this->ensureTablesExist();

            $deleted = DB::table('atencion_medica_citas')->where('id', $id)->delete();
            if (!$deleted) {
                return response()->json(['error' => 'Cita no encontrada.'], 404);
            }

            return response()->json([
                'message' => 'Cita eliminada.',
            ], 200);
        } catch (\Throwable $e) {
            \Log::error('Error en AtencionMedicaController::destroyCita: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al eliminar cita médica',
                'message' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Devuelve los conductores con restricciones médicas / vehículos restringidos activos
     * para validación en Programación y Logística.
     */
    public function restriccionesActivas()
    {
        try {
            $this->ensureTablesExist();

            $rows = DB::table('atencion_medica_pacientes as p')
                ->join('conductores as c', 'p.conductor_id', '=', 'c.id')
                ->select(
                    'p.id',
                    'p.conductor_id',
                    'p.estatus_control',
                    'p.vehiculos_restringidos',
                    'p.restricciones_medicas',
                    'c.tarjeton',
                    'c.nombres',
                    'c.apellidos'
                )
                ->get();

            $lista = [];
            foreach ($rows as $r) {
                $vehiculos = $this->decodificarVehiculos($r->vehiculos_restringidos ?? null);
                $texto = trim((string) ($r->restricciones_medicas ?? ''));
                if (empty($vehiculos) && $texto === '') {
                    continue;
                }
                $tarjetonLimpio = explode('_BAJA_', (string) ($r->tarjeton ?? ''))[0];
                $nombreFull = trim(($r->apellidos ?? '') . ' ' . ($r->nombres ?? ''));
                $lista[] = [
                    'paciente_id' => (int) $r->id,
                    'conductor_id' => (int) $r->conductor_id,
                    'tarjeton' => $tarjetonLimpio,
                    'nombre' => $this->formatearNombreTitulo($nombreFull) ?? 'Sin nombre',
                    'estatus_control' => $r->estatus_control ?? 'EN_CONTROL',
                    'estatus_control_label' => ($r->estatus_control ?? '') === 'SIN_CONTROL' ? 'Sin control' : 'En control',
                    'vehiculos_restringidos' => $vehiculos,
                    'restricciones_medicas' => $texto,
                ];
            }

            return response()->json([
                'restricciones' => $lista,
            ], 200);
        } catch (\Throwable $e) {
            \Log::error('Error en AtencionMedicaController::restriccionesActivas: ' . $e->getMessage());
            return response()->json([
                'error' => 'Error al consultar restricciones médicas',
                'message' => $e->getMessage(),
            ], 500);
        }
    }
}
