<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Agrega de forma aditiva y no destructiva los campos de contratación y validación RH/DAF
     * (fecha_contrato, numero_empleado si faltara y validacion_rh_daf) a la tabla conductores.
     */
    public function up(): void
    {
        if (Schema::hasTable('conductores')) {
            Schema::table('conductores', function (Blueprint $table) {
                if (!Schema::hasColumn('conductores', 'fecha_contrato')) {
                    $table->date('fecha_contrato')->nullable();
                }
                if (!Schema::hasColumn('conductores', 'numero_empleado')) {
                    $table->string('numero_empleado', 50)->nullable();
                }
                if (!Schema::hasColumn('conductores', 'validacion_rh_daf')) {
                    $table->boolean('validacion_rh_daf')->default(false);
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
