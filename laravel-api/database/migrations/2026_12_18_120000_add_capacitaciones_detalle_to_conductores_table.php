<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Agrega de forma aditiva y no destructiva el historial acumulativo de capacitaciones
     * (fecha, nombre del curso y horas) a la tabla conductores.
     */
    public function up(): void
    {
        if (Schema::hasTable('conductores') && !Schema::hasColumn('conductores', 'capacitaciones_detalle')) {
            Schema::table('conductores', function (Blueprint $table) {
                $table->json('capacitaciones_detalle')->nullable();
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

