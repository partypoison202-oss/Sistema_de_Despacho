<?php

namespace App\Http\Controllers\API;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Cache;
use Carbon\Carbon;
use App\Models\User;

class AuthController extends Controller
{
    public function login(Request $request)
    {
        $request->validate([
            'usuario'   => 'required|string',
            'contrasena'=> 'required|string',
        ]);

        $user = User::with('role')->where('usuario', $request->usuario)->first();

        if (!$user || !Hash::check($request->contrasena, $user->contrasena)) {
            return response()->json([
                'message' => 'Usuario o contraseña incorrectos'
            ], 401);
        }

        if (!$user->activo) {
            return response()->json([
                'message' => 'Usuario inactivo. Contacte al administrador.'
            ], 403);
        }

        $token = null;
        for ($i = 0; $i < 3; $i++) {
            try {
                $token = $user->createToken('auth_token')->plainTextToken;
                break;
            } catch (\Throwable $e) {
                if ($i === 2) {
                    \Illuminate\Support\Facades\Log::error("Error crítico generando token para {$user->usuario}: " . $e->getMessage());
                    throw $e;
                }
                usleep(150000); // 150ms
            }
        }

        // Registrar presencia en línea y última conexión
        $tz = config('app.timezone', 'America/Mexico_City');
        Cache::put('user_online_' . $user->id, true, now()->addMinutes(5));
        Cache::put('user_last_seen_' . $user->id, Carbon::now($tz)->toIso8601String(), now()->addDays(7));
        try {
            $user->forceFill(['ultima_conexion' => now()])->save();
        } catch (\Throwable $e) {
            // Silencioso si la columna aún no ha sido migrada en la base de datos de producción
        }

        // Cargar módulos del usuario (con fallback por rol si no tiene registros)
        $modulos = $this->resolverModulosUsuario($user);
        $pantallaCargaActiva = $this->obtenerEstadoPantallaCarga();
        $escalaGrisesActiva = $this->obtenerEstadoEscalaGrises();

        return response()->json([
            'access_token'          => $token,
            'token_type'            => 'Bearer',
            'pantalla_carga_activa' => $pantallaCargaActiva,
            'escala_grises_activa'  => $escalaGrisesActiva,
            'user'                  => array_merge($user->toArray(), [
                'modulos'               => $modulos,
                'pantalla_carga_activa' => $pantallaCargaActiva,
                'escala_grises_activa'  => $escalaGrisesActiva,
            ]),
        ]);
    }

    public function logout(Request $request)
    {
        $user = $request->user() ?: $request->user('sanctum');
        if ($user) {
            Cache::forget('user_online_' . $user->id);
            try {
                $user->forceFill(['ultima_conexion' => now()])->save();
            } catch (\Throwable $e) {
                // Silencioso si no existe la columna
            }
            $token = $user->currentAccessToken();
            if ($token) {
                $token->delete();
            }
        }

        return response()->json([
            'message' => 'Sesión cerrada exitosamente'
        ]);
    }

    public function heartbeat(Request $request)
    {
        $user = $request->user() ?: $request->user('sanctum');
        if ($user) {
            $tz = config('app.timezone', 'America/Mexico_City');
            Cache::put('user_online_' . $user->id, true, now()->addMinutes(5));
            Cache::put('user_last_seen_' . $user->id, Carbon::now($tz)->toIso8601String(), now()->addDays(7));

            // Optimización: evitar escrituras intensivas en base de datos. Solo sincronizar DB cada 60s.
            if (!Cache::has('user_db_sync_' . $user->id)) {
                Cache::put('user_db_sync_' . $user->id, true, now()->addSeconds(60));

                $token = $user->currentAccessToken();
                if ($token && method_exists($token, 'forceFill')) {
                    try {
                        $token->forceFill(['last_used_at' => now()])->save();
                    } catch (\Throwable $e) {
                    }
                }

                try {
                    $user->forceFill(['ultima_conexion' => now()])->save();
                } catch (\Throwable $e) {
                    // Silencioso si la columna aún no existe
                }
            }
        }

        return response()->json([
            'status'                => 'success',
            'is_online'             => true,
            'timestamp'             => now()->timestamp,
            'pantalla_carga_activa' => $this->obtenerEstadoPantallaCarga(),
            'escala_grises_activa'  => $this->obtenerEstadoEscalaGrises(),
        ]);
    }

    public function me(Request $request)
    {
        $user    = $request->user()->load('role');
        $modulos = $this->resolverModulosUsuario($user);

        return response()->json(
            array_merge($user->toArray(), [
                'modulos'               => $modulos,
                'pantalla_carga_activa' => $this->obtenerEstadoPantallaCarga(),
                'escala_grises_activa'  => $this->obtenerEstadoEscalaGrises(),
            ])
        );
    }

    public function estadoPantallaCarga()
    {
        return response()->json([
            'status'                => 'success',
            'pantalla_carga_activa' => $this->obtenerEstadoPantallaCarga(),
        ]);
    }

    public function togglePantallaCarga(Request $request)
    {
        $user = $request->user()->load('role');
        $rolCodigo = strtoupper(trim($user->role->codigo ?? ''));
        $rolNombre = strtoupper(trim($user->role->nombre ?? ''));
        $esAdmin = ($rolCodigo === 'ADMINISTRADOR' || $rolNombre === 'ADMINISTRADOR');
        $userUsuario = strtolower(trim($user->usuario ?? ''));
        $esEnrique = ($userUsuario === 'enrique_hernandez');
        $esLuis = ($userUsuario === 'luis_vargas');

        if (!$esAdmin && !$esEnrique && !$esLuis) {
            return response()->json(['message' => 'No autorizado'], 403);
        }

        $activa = (bool) $request->input('activa', false);
        $estadoActualizado = $this->establecerEstadoPantallaCarga($activa);

        return response()->json([
            'status'                => 'success',
            'pantalla_carga_activa' => $estadoActualizado,
        ]);
    }

    public function estadoEscalaGrises()
    {
        return response()->json([
            'status'               => 'success',
            'escala_grises_activa' => $this->obtenerEstadoEscalaGrises(),
        ]);
    }

    public function toggleEscalaGrises(Request $request)
    {
        $user = $request->user()->load('role');
        $rolCodigo = strtoupper(trim($user->role->codigo ?? ''));
        $rolNombre = strtoupper(trim($user->role->nombre ?? ''));
        $esAdmin = ($rolCodigo === 'ADMINISTRADOR' || $rolNombre === 'ADMINISTRADOR');

        if (!$esAdmin) {
            return response()->json([
                'message' => 'No autorizado. Solo los administradores pueden modificar la escala de grises.',
            ], 403);
        }

        $activa = (bool) $request->input('activa', false);
        $estadoActualizado = $this->establecerEstadoEscalaGrises($activa);

        return response()->json([
            'status'               => 'success',
            'escala_grises_activa' => $estadoActualizado,
        ]);
    }

    private function asegurarTablaSistemaConfig(): void
    {
        if (!Cache::has('tabla_sistema_config_lista')) {
            if (!\Illuminate\Support\Facades\Schema::hasTable('sistema_configuracion')) {
                \Illuminate\Support\Facades\Schema::create('sistema_configuracion', function (\Illuminate\Database\Schema\Blueprint $table) {
                    $table->string('clave', 100)->primary();
                    $table->string('valor', 255)->nullable();
                    $table->timestamp('updated_at')->nullable();
                });
            }
            Cache::put('tabla_sistema_config_lista', true, now()->addHours(24));
        }
    }

    private function obtenerEstadoPantallaCarga(): bool
    {
        try {
            $valor = Cache::remember('acotma_pantalla_carga_db_val', 15, function () {
                $this->asegurarTablaSistemaConfig();
                $v = \Illuminate\Support\Facades\DB::table('sistema_configuracion')
                    ->where('clave', 'pantalla_carga_activa')
                    ->value('valor');
                return $v !== null ? (string) $v : '0';
            });
            return $valor === '1' || $valor === 'true';
        } catch (\Throwable $e) {
            return (bool) Cache::get('acotma_pantalla_carga_activa', false);
        }
    }

    private function establecerEstadoPantallaCarga(bool $activa): bool
    {
        if ($activa) {
            Cache::put('acotma_pantalla_carga_activa', true, now()->addDays(7));
        } else {
            Cache::forget('acotma_pantalla_carga_activa');
        }
        Cache::put('acotma_pantalla_carga_db_val', $activa ? '1' : '0', 15);

        try {
            $this->asegurarTablaSistemaConfig();
            \Illuminate\Support\Facades\DB::table('sistema_configuracion')->updateOrInsert(
                ['clave' => 'pantalla_carga_activa'],
                [
                    'valor'      => $activa ? '1' : '0',
                    'updated_at' => now(),
                ]
            );
            return $activa;
        } catch (\Throwable $e) {
            return (bool) Cache::get('acotma_pantalla_carga_activa', false);
        }
    }

    private function obtenerEstadoEscalaGrises(): bool
    {
        try {
            $valor = Cache::remember('acotma_escala_grises_db_val', 15, function () {
                $this->asegurarTablaSistemaConfig();
                $v = \Illuminate\Support\Facades\DB::table('sistema_configuracion')
                    ->where('clave', 'escala_grises_activa')
                    ->value('valor');
                return $v !== null ? (string) $v : '0';
            });
            return $valor === '1' || $valor === 'true';
        } catch (\Throwable $e) {
            return (bool) Cache::get('acotma_escala_grises_activa', false);
        }
    }

    private function establecerEstadoEscalaGrises(bool $activa): bool
    {
        if ($activa) {
            Cache::put('acotma_escala_grises_activa', true, now()->addDays(30));
        } else {
            Cache::forget('acotma_escala_grises_activa');
        }
        Cache::put('acotma_escala_grises_db_val', $activa ? '1' : '0', 15);

        try {
            $this->asegurarTablaSistemaConfig();
            \Illuminate\Support\Facades\DB::table('sistema_configuracion')->updateOrInsert(
                ['clave' => 'escala_grises_activa'],
                [
                    'valor'      => $activa ? '1' : '0',
                    'updated_at' => now(),
                ]
            );
            return $activa;
        } catch (\Throwable $e) {
            return (bool) Cache::get('acotma_escala_grises_activa', false);
        }
    }

    private function getDefaultModulesByRole(string $role, string $usuario): array
    {
        if ($usuario === 'Miguel_Odon') {
            return ['despacho', 'operadores'];
        }
        $defaults = [
            'ADMINISTRADOR'        => ['despacho','encierro','capturista','relevos','mantenimiento','centro_control','historial','titan','siniestros','atencion_medica','infraccion','mesa_control','operadores','maniobristas','carga_combustible','general','programacion_pasteles'],
            'LECTURA'              => ['despacho','encierro','capturista','relevos','mantenimiento','centro_control','historial','titan','siniestros','atencion_medica','infraccion','mesa_control','operadores','maniobristas','carga_combustible','general','programacion_pasteles'],
            'DESPACHO'             => ['despacho', 'historial'],
            'PLATAFORMA'           => ['mesa_control', 'historial'],
            'MESA_CONTROL'         => ['mesa_control', 'relevos', 'centro_control', 'historial'],
            'MESA_DE_CONTROL'      => ['mesa_control', 'relevos', 'centro_control', 'historial'],
            'PROGRAMACION'         => ['capturista', 'relevos', 'historial'],
            'PASTELES'             => ['centro_control', 'mesa_control', 'programacion_pasteles', 'encierro', 'historial'],
            'PROGRAMACION_PASTELES' => ['centro_control', 'mesa_control', 'programacion_pasteles', 'encierro', 'historial'],
            'GESTOR_OPERADORES'    => ['operadores', 'historial'],
            'ENCIERRO'             => ['encierro', 'historial'],
            'CENTRO_CONTROL'       => ['centro_control', 'historial'],
            'TITAN'                => ['titan'],
            'INFRACCION'           => ['infraccion'],
            'GENERAL'              => ['general'],
            'MANTENIMIENTO'        => ['mantenimiento', 'carga_combustible', 'historial'],
            'CARGA_DE_COMBUSTIBLE' => ['carga_combustible'],
        ];
        return $defaults[$role] ?? [];
    }

    /**
     * Resuelve los módulos disponibles para el usuario, aplicando
     * fallback inteligente por rol en caso de no tener módulos asignados en BD.
     */
    private function resolverModulosUsuario($user): array
    {
        $modulosObjects = $user->modulos()->select('modulo_codigo', 'solo_lectura')->get()->toArray();
        $modulos = array_column($modulosObjects, 'modulo_codigo');
        $roleCode = $user->role->codigo ?? '';

        if ($roleCode === 'PASTELES') {
            foreach (['centro_control', 'mesa_control', 'programacion_pasteles'] as $dp) {
                if (!in_array($dp, $modulos)) {
                    $modulosObjects[] = ['modulo_codigo' => $dp, 'solo_lectura' => false];
                    $modulos[] = $dp;
                }
            }
        }

        if (in_array($roleCode, ['GESTOR_OPERADORES', 'GESTOR_DE_OPERADORES']) && !in_array('historial', $modulos)) {
            $modulosObjects[] = ['modulo_codigo' => 'historial', 'solo_lectura' => false];
            $modulos[] = 'historial';
        }

        if (empty($modulosObjects) && $roleCode !== '') {
            $rawFallbacks = $this->getDefaultModulesByRole($roleCode, $user->usuario ?? '');
            $isLecturaRole = ($roleCode === 'LECTURA');
            
            return array_map(function($fb) use ($isLecturaRole) {
                return ['modulo_codigo' => $fb, 'solo_lectura' => $isLecturaRole];
            }, $rawFallbacks);
        }

        return $modulosObjects;
    }
}
