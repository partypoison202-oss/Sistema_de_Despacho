import React, { useContext, useState } from 'react';
import Swal from 'sweetalert2';
import { useSettings } from '../../context/SettingsContext';
import { AuthContext } from '../../context/AuthContext';
import './AjustesModal.css';

const AjustesModal = ({ onClose }) => {
  const { fontSize, setFontSize, showClock, setShowClock } = useSettings();
  const {
    esAdministrador,
    escalaGrisesActiva,
    actualizandoEscalaGrises,
    cambiarEstadoEscalaGrises,
  } = useContext(AuthContext) || {};
  const [feedbackGrises, setFeedbackGrises] = useState('');

  const handleToggleEscalaGrises = async (activar) => {
    if (actualizandoEscalaGrises || Boolean(escalaGrisesActiva) === activar) {
      return;
    }
    setFeedbackGrises('');
    const result = await cambiarEstadoEscalaGrises(activar);
    if (result?.ok) {
      setFeedbackGrises(
        result.activa
          ? 'Escala de grises activada para todos los usuarios.'
          : 'Colores originales restaurados para todos los usuarios.'
      );
    } else {
      Swal.fire({
        icon: 'error',
        title: 'No se pudo actualizar',
        text: result?.message || 'Ocurrió un error al cambiar la escala de grises.',
        confirmButtonColor: '#601a2a',
      });
    }
  };

  return (
    <div className="ajustes-modal-overlay" onClick={onClose}>
      <div className="ajustes-modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="ajustes-modal-header">
          <h2>Ajustes del Sistema</h2>
          <button className="ajustes-modal-close" onClick={onClose}>×</button>
        </div>
        
        <div className="ajustes-modal-body">
          <div className="ajuste-section">
            <label className="ajuste-label">Tamaño de Letra</label>
            <p className="ajuste-desc">Selecciona el tamaño de letra para mejorar tu experiencia visual.</p>
            
            <div className="font-size-options">
              <button 
                type="button"
                className={`font-btn ${fontSize === 'normal' ? 'active' : ''}`}
                onClick={() => setFontSize('normal')}
              >
                Normal
              </button>
              <button 
                type="button"
                className={`font-btn ${fontSize === 'large' ? 'active' : ''}`}
                onClick={() => setFontSize('large')}
              >
                Grande
              </button>
              <button 
                type="button"
                className={`font-btn ${fontSize === 'xlarge' ? 'active' : ''}`}
                onClick={() => setFontSize('xlarge')}
              >
                Muy Grande
              </button>
            </div>
            
            <div className="font-size-preview">
              <p>Texto de prueba para el tamaño de letra.</p>
            </div>
          </div>

          <hr className="ajuste-divider" />

          <div className="ajuste-section">
            <label className="ajuste-label">Reloj Global</label>
            <p className="ajuste-desc">Muestra u oculta el reloj flotante en las pantallas del sistema.</p>
            
            <div className="font-size-options">
              <button 
                type="button"
                className={`font-btn ${showClock ? 'active' : ''}`}
                onClick={() => setShowClock(true)}
              >
                Activado
              </button>
              <button 
                type="button"
                className={`font-btn ${!showClock ? 'active' : ''}`}
                onClick={() => setShowClock(false)}
              >
                Desactivado
              </button>
            </div>
          </div>

          {esAdministrador && (
            <>
              <hr className="ajuste-divider" />

              <div className="ajuste-section">
                <div className="ajuste-label-row">
                  <label className="ajuste-label">Escala de Grises</label>
                  <span className="ajuste-admin-badge">Admin · Global</span>
                </div>
                <p className="ajuste-desc">
                  Cambia los colores de todo el sistema a escala de grises para todos los usuarios y dispositivos hasta que un administrador lo desactive.
                </p>

                <div className="font-size-options">
                  <button
                    type="button"
                    className={`font-btn ${escalaGrisesActiva ? 'active' : ''}`}
                    onClick={() => handleToggleEscalaGrises(true)}
                    disabled={actualizandoEscalaGrises}
                  >
                    {actualizandoEscalaGrises && !escalaGrisesActiva ? 'Activando...' : 'Activado'}
                  </button>
                  <button
                    type="button"
                    className={`font-btn ${!escalaGrisesActiva ? 'active' : ''}`}
                    onClick={() => handleToggleEscalaGrises(false)}
                    disabled={actualizandoEscalaGrises}
                  >
                    {actualizandoEscalaGrises && escalaGrisesActiva ? 'Desactivando...' : 'Desactivado'}
                  </button>
                </div>

                {feedbackGrises && (
                  <p className="ajuste-feedback">{feedbackGrises}</p>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default AjustesModal;
