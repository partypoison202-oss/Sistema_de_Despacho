<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Agrega de forma aditiva y no destructiva los campos de documentación
     * del operador (fechas de tarjetón y número de licencia) a la tabla conductores.
     * Nota: vigencia_licencia (vencimiento de licencia) ya existe en el esquema base.
     */
    public function up(): void
    {
        if (Schema::hasTable('conductores')) {
            Schema::table('conductores', function (Blueprint $table) {
                if (!Schema::hasColumn('conductores', 'expedicion_tarjeton')) {
                    $table->date('expedicion_tarjeton')->nullable();
                }
                if (!Schema::hasColumn('conductores', 'vencimiento_tarjeton')) {
                    $table->date('vencimiento_tarjeton')->nullable();
                }
                if (!Schema::hasColumn('conductores', 'numero_licencia')) {
                    $table->string('numero_licencia', 50)->nullable();
                }
                if (!Schema::hasColumn('conductores', 'vigencia_licencia')) {
                    $table->date('vigencia_licencia')->nullable();
                }
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        // Migración aditiva y no destructiva para preservar datos históricos en producción.
    }
};
