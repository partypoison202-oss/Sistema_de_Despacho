<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Tablas operativas e históricas donde se almacena o replica la nueva hora de acople.
     */
    protected $tables = [
        'informacion_operativa',
        'informacion_operativa_manana',
        'informacion_operativa_sabado',
        'informacion_operativa_domingo',
        'informacion_operativa_lunes',
        'informacion_operativa_festivo',
        'programacion_inicial',
        'historial_operativo',
    ];

    /**
     * Run the migrations.
     */
    public function up(): void
    {
        foreach ($this->tables as $tableName) {
            if (Schema::hasTable($tableName)) {
                if (!Schema::hasColumn($tableName, 'nueva_hora_acople')) {
                    Schema::table($tableName, function (Blueprint $table) {
                        $table->string('nueva_hora_acople', 50)->nullable()->after('acople');
                    });
                }
            }
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        foreach ($this->tables as $tableName) {
            if (Schema::hasTable($tableName)) {
                if (Schema::hasColumn($tableName, 'nueva_hora_acople')) {
                    Schema::table($tableName, function (Blueprint $table) {
                        $table->dropColumn('nueva_hora_acople');
                    });
                }
            }
        }
    }
};
