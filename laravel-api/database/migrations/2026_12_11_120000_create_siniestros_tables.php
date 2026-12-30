<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('siniestros')) {
            Schema::create('siniestros', function (Blueprint $table) {
                $table->id();
                $table->string('folio', 40)->nullable()->unique();
                $table->string('tipo_evento', 50); // ACCIDENTE, CHOQUE, ATROPELLADO, CODIGO_ROJO, CODIGO_AMBAR, CODIGO_NARANJA, PERCANCE, OTRO
                $table->date('fecha_evento');
                $table->string('hora_evento', 20)->nullable();

                // Unidad y operación
                $table->unsignedBigInteger('unidad_id')->nullable()->index();
                $table->string('numero_economico', 50)->nullable();
                $table->string('tipo_unidad', 60)->nullable();
                $table->string('ruta', 100)->nullable();
                $table->string('corrida', 50)->nullable();

                // Conductor vinculado automáticamente a su expediente
                $table->unsignedBigInteger('conductor_id')->nullable()->index();
                $table->string('conductor_tarjeton', 50)->nullable()->index();
                $table->string('conductor_nombre', 200)->nullable();

                // Ubicación y narrativa
                $table->string('ubicacion', 255)->nullable();
                $table->string('estacion_hecho', 150)->nullable();
                $table->string('ubicacion_gps', 150)->nullable();
                $table->text('descripcion_hechos');

                // Afectados y daños
                $table->integer('lesionados_cantidad')->default(0);
                $table->integer('fallecidos_cantidad')->default(0);
                $table->text('nombres_afectados')->nullable();
                $table->boolean('amerita_traslado')->nullable();
                $table->text('diagnostico_preliminar')->nullable();
                $table->text('danos_unidad')->nullable();
                $table->decimal('costo_estimado', 12, 2)->nullable();

                // Tercero / particular y seguro
                $table->string('tercero_nombre', 200)->nullable();
                $table->string('tercero_vehiculo', 150)->nullable();
                $table->string('tercero_placas', 40)->nullable();
                $table->string('tercero_telefono', 40)->nullable();
                $table->boolean('con_seguro')->nullable();
                $table->string('aseguradora', 150)->nullable();
                $table->string('numero_siniestro_aseguradora', 100)->nullable();
                $table->string('responsabilidad', 40)->default('PENDIENTE'); // PENDIENTE, CONDUCTOR, TERCERO, COMPARTIDA, NO_APLICA

                // Autoridades y seguimiento
                $table->string('autoridad_interviniente', 150)->nullable();
                $table->boolean('puesto_disposicion')->nullable();
                $table->string('estatus_legal', 150)->nullable();
                $table->text('asistencia_sitio')->nullable(); // JSON array
                $table->string('estatus_seguimiento', 40)->default('ABIERTO'); // ABIERTO, EN_SEGUIMIENTO, EN_PROCESO_LEGAL, CERRADO
                $table->text('observaciones')->nullable();

                // Auditoría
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
    }

    public function down(): void
    {
        Schema::dropIfExists('siniestros_seguimientos');
        Schema::dropIfExists('siniestros_fotos');
        Schema::dropIfExists('siniestros');
    }
};
