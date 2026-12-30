import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';

const CALENDAR_WIDTH = 288; // w-72
const CALENDAR_HEIGHT = 320; // approx height

const AppleDatePicker = ({ value, onChange, placeholder = "Seleccionar fecha", disableFuture = true, disablePast = false, mode = "date", minDate, maxDate, showIcon = true }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [view, setView] = useState(mode === 'month' ? 'months' : 'days'); // 'days' | 'months' | 'years'
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const wrapperRef = useRef(null);
  const buttonRef = useRef(null);
  const calendarRef = useRef(null);
  const yearsContainerRef = useRef(null);

  // Sincroniza el mes con la fecha seleccionada
  useEffect(() => {
    if (value) {
      const parts = value.split('-');
      if (parts.length === 3) {
        setCurrentMonth(new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2])));
      } else {
        setCurrentMonth(new Date(value));
      }
    }
  }, [value]);

  // Calcula la posición del calendario
  const updatePosition = useCallback(() => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const margin = 8;

    let left = rect.left + rect.width / 2 - CALENDAR_WIDTH / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - CALENDAR_WIDTH - margin));

    let top = rect.bottom + 8;
    if (top + CALENDAR_HEIGHT > window.innerHeight && rect.top - CALENDAR_HEIGHT - 8 > 0) {
      top = rect.top - CALENDAR_HEIGHT - 8;
    }

    setCoords({ top, left });
  }, []);

  // Reposiciona al abrir y en eventos de resize/scroll
  useEffect(() => {
    if (!isOpen) {
      setView(mode === 'month' ? 'months' : 'days');
      return;
    }
    updatePosition();

    const handleReposition = () => updatePosition();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [isOpen, updatePosition]);

  // Cierra al hacer clic fuera
  useEffect(() => {
    const handleClickOutside = (event) => {
      const clickedButton = buttonRef.current && buttonRef.current.contains(event.target);
      const clickedCalendar = calendarRef.current && calendarRef.current.contains(event.target);
      if (!clickedButton && !clickedCalendar) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  // Evitar que la tabla o página de atrás se mueva mientras la ventana del calendario está abierta
  useEffect(() => {
    if (!isOpen) return;
    const preventOutsideScroll = (e) => {
      if (calendarRef.current && calendarRef.current.contains(e.target)) {
        return;
      }
      e.preventDefault();
    };
    window.addEventListener('wheel', preventOutsideScroll, { passive: false });
    window.addEventListener('touchmove', preventOutsideScroll, { passive: false });
    return () => {
      window.removeEventListener('wheel', preventOutsideScroll);
      window.removeEventListener('touchmove', preventOutsideScroll);
    };
  }, [isOpen]);

  // Centrar año seleccionado dentro del contenedor propio sin mover el scroll de la página de atrás
  useEffect(() => {
    if (view === 'years' && yearsContainerRef.current) {
      const container = yearsContainerRef.current;
      const selectedBtn = container.querySelector('.selected-year');
      if (selectedBtn) {
        container.scrollTop =
          selectedBtn.offsetTop - container.clientHeight / 2 + selectedBtn.clientHeight / 2;
      }
    }
  }, [view]);

  const daysInMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0).getDate();
  const firstDayOfMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1).getDay();

  const today = new Date();
  const todayDateOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  const parsedMinDate = (() => {
    if (!minDate) return null;
    const parts = String(minDate).split('-');
    if (parts.length !== 3) return null;
    return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
  })();

  const parsedMaxDate = (() => {
    if (!maxDate) return null;
    const parts = String(maxDate).split('-');
    if (parts.length !== 3) return null;
    return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
  })();

  const effectiveMaxDate = (() => {
    if (disableFuture && parsedMaxDate) {
      return parsedMaxDate < todayDateOnly ? parsedMaxDate : todayDateOnly;
    }
    if (disableFuture) return todayDateOnly;
    return parsedMaxDate;
  })();

  const effectiveMinDate = (() => {
    if (disablePast && parsedMinDate) {
      return parsedMinDate > todayDateOnly ? parsedMinDate : todayDateOnly;
    }
    if (disablePast) return todayDateOnly;
    return parsedMinDate;
  })();

  const isPrevMonthDisabled = !!effectiveMinDate && (
    currentMonth.getFullYear() < effectiveMinDate.getFullYear() ||
    (currentMonth.getFullYear() === effectiveMinDate.getFullYear() && currentMonth.getMonth() <= effectiveMinDate.getMonth())
  );

  const isNextMonthDisabled = !!effectiveMaxDate && (
    currentMonth.getFullYear() > effectiveMaxDate.getFullYear() ||
    (currentMonth.getFullYear() === effectiveMaxDate.getFullYear() && currentMonth.getMonth() >= effectiveMaxDate.getMonth())
  );

  const handlePrevMonth = (e) => {
    e.stopPropagation();
    if (isPrevMonthDisabled) return;
    const prevMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1);
    setCurrentMonth(prevMonth);
  };

  const handleNextMonth = (e) => {
    e.stopPropagation();
    if (isNextMonthDisabled) return;
    const nextMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1);
    setCurrentMonth(nextMonth);
  };

  const handleSelectDate = (day) => {
    const selectedDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), day);
    if (effectiveMaxDate && selectedDate > effectiveMaxDate) return;
    if (effectiveMinDate && selectedDate < effectiveMinDate) return;
    const yyyy = selectedDate.getFullYear();
    const mm = String(selectedDate.getMonth() + 1).padStart(2, '0');
    const dd = String(selectedDate.getDate()).padStart(2, '0');
    onChange(`${yyyy}-${mm}-${dd}`);
    setIsOpen(false);
  };

  const handleTodaySelect = (e) => {
    e.stopPropagation();
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    setCurrentMonth(today);
    onChange(`${yyyy}-${mm}-${dd}`);
    setIsOpen(false);
  };

  const formatDisplayValue = () => {
    if (!value) return placeholder;
    const parts = value.split('-');
    if (parts.length === 3) {
      if (mode === 'month') {
        const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]), 12, 0, 0);
        const meses = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
        return `${meses[d.getMonth()]} ${d.getFullYear()}`;
      }
      const day = String(parts[2]).padStart(2, '0');
      const month = String(parts[1]).padStart(2, '0');
      const year = parts[0];
      return `${day}/${month}/${year}`;
    }
    return value;
  };

  const days = [];
  for (let i = 0; i < firstDayOfMonth; i++) {
    days.push(<div key={`empty-${i}`} className="w-8 h-8"></div>);
  }

  let selYear = null, selMonth = null, selDay = null;
  if (value) {
    const parts = value.split('-');
    if (parts.length === 3) {
      selYear = parseInt(parts[0]);
      selMonth = parseInt(parts[1]) - 1;
      selDay = parseInt(parts[2]);
    }
  }

  for (let i = 1; i <= daysInMonth; i++) {
    const isSelected = selYear === currentMonth.getFullYear() && selMonth === currentMonth.getMonth() && selDay === i;
    const isToday = today.getDate() === i && today.getMonth() === currentMonth.getMonth() && today.getFullYear() === currentMonth.getFullYear();
    const currentDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), i);
    
    const isBeforeMin = !!effectiveMinDate && currentDate < effectiveMinDate;
    const isAfterMax = !!effectiveMaxDate && currentDate > effectiveMaxDate;

    const isDisabled = isBeforeMin || isAfterMax;

    days.push(
      <button
        key={`day-${i}`}
        type="button"
        disabled={isDisabled}
        onClick={(e) => {
          e.stopPropagation();
          if (!isDisabled) handleSelectDate(i);
        }}
        style={isDisabled ? { opacity: 0.3, cursor: 'not-allowed', pointerEvents: 'none', textDecoration: 'line-through' } : undefined}
        className={`w-8 h-8 flex items-center justify-center rounded-full text-xs transition-all duration-150
          ${isDisabled ? 'opacity-30 cursor-not-allowed text-slate-400 font-normal line-through pointer-events-none' : 'active:scale-90 font-semibold cursor-pointer'}
          ${!isDisabled && isSelected 
            ? 'bg-gradient-to-br from-[#6b1d33] to-[#8d2745] text-white shadow-md shadow-[#6b1d33]/30 scale-105' 
            : !isDisabled && isToday 
              ? 'text-[#6b1d33] bg-[#6b1d33]/15 font-bold border border-[#6b1d33]/30' 
              : !isDisabled ? 'text-slate-700 hover:bg-slate-100 hover:text-slate-900' : ''}
        `}
      >
        {i}
      </button>
    );
  }

  const monthNames = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

  return (
    <div className="relative inline-block w-full select-none" ref={wrapperRef}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between gap-2 px-3.5 py-2 bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-2xl shadow-sm hover:shadow hover:bg-white active:scale-[0.98] transition-all duration-150 cursor-pointer"
        style={{ minHeight: '42px' }}
      >
        <div className="flex items-center gap-2 text-slate-700">
          {showIcon && (
            <svg className="w-4 h-4 text-[#6b1d33]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          )}
          <span className={`text-xs sm:text-sm font-semibold ${value ? 'text-slate-800' : 'text-slate-400'}`}>
            {formatDisplayValue()}
          </span>
        </div>
        <svg 
          className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${isOpen ? 'rotate-180 text-[#6b1d33]' : ''}`} 
          fill="none" 
          viewBox="0 0 24 24" 
          stroke="currentColor"
          strokeWidth={2.5}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && typeof document !== 'undefined' && createPortal(
        <div 
          ref={calendarRef}
          className="fixed z-[99999] bg-white/95 backdrop-blur-2xl rounded-3xl shadow-2xl border border-slate-100 p-4 w-72 animate-fade-in-up transition-all"
          style={{ 
            top: coords.top, 
            left: coords.left,
            boxShadow: '0 20px 40px -15px rgba(0, 0, 0, 0.15), 0 0 1px 1px rgba(0,0,0,0.05)' 
          }}
        >
          <div className="flex items-center justify-between mb-3 px-1">
            <button 
              type="button" 
              onClick={handlePrevMonth} 
              disabled={isPrevMonthDisabled}
              className={`p-1.5 rounded-full transition-all ${isPrevMonthDisabled ? 'opacity-30 cursor-not-allowed text-slate-400 pointer-events-none' : 'hover:bg-slate-100 text-[#6b1d33] active:scale-95'}`}
              title="Mes anterior"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
            </button>

            <div className="flex items-center gap-1">
              {mode !== 'month' && (
                <span className="font-bold text-slate-800 text-sm tracking-tight">
                  {monthNames[currentMonth.getMonth()]}
                </span>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setView(view === 'years' ? (mode === 'month' ? 'months' : 'days') : 'years');
                }}
                className={`font-extrabold text-sm px-2 py-0.5 rounded-md transition-colors ${view === 'years' ? 'bg-[#6b1d33] text-white shadow-sm' : 'text-[#6b1d33] hover:bg-slate-100'}`}
              >
                {currentMonth.getFullYear()}
              </button>
            </div>

            <button 
              type="button" 
              onClick={handleNextMonth} 
              disabled={isNextMonthDisabled}
              className={`p-1.5 rounded-full transition-all ${isNextMonthDisabled ? 'opacity-30 cursor-not-allowed text-slate-400 pointer-events-none' : 'hover:bg-slate-100 text-[#6b1d33] active:scale-95'}`}
              title="Mes siguiente"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>

          {view === 'days' ? (
            <>
              <div className="grid grid-cols-7 gap-1 mb-2">
                {['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'].map((day, idx) => (
                  <div key={day} className={`text-center text-[10px] font-bold uppercase tracking-wider ${idx === 0 || idx === 6 ? 'text-slate-400' : 'text-slate-500'}`}>
                    {day}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {days}
              </div>
            </>
          ) : view === 'months' ? (
            <div className="grid grid-cols-3 gap-2 mt-4 mb-2">
              {monthNames.map((m, idx) => {
                let isSelected = false;
                if (value) {
                  const parts = value.split('-');
                  if (parts.length === 3) {
                    isSelected = parseInt(parts[1]) - 1 === idx && parseInt(parts[0]) === currentMonth.getFullYear();
                  }
                }
                const isFuture = disableFuture && currentMonth.getFullYear() === today.getFullYear() && idx > today.getMonth();
                const isPast = disablePast && currentMonth.getFullYear() === today.getFullYear() && idx < today.getMonth();
                const isFutureYear = disableFuture && currentMonth.getFullYear() > today.getFullYear();
                const isPastYear = disablePast && currentMonth.getFullYear() < today.getFullYear();
                const isDisabled = isFuture || isPast || isFutureYear || isPastYear;

                return (
                  <button
                    key={m}
                    type="button"
                    disabled={isDisabled}
                    onClick={(e) => {
                      e.stopPropagation();
                      const newMonthStr = String(idx + 1).padStart(2, '0');
                      const yearStr = currentMonth.getFullYear();
                      onChange(`${yearStr}-${newMonthStr}-01`);
                      setIsOpen(false);
                    }}
                    className={`py-3 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                      isDisabled ? 'opacity-30 cursor-not-allowed text-slate-400' :
                      isSelected 
                        ? 'bg-gradient-to-br from-[#6b1d33] to-[#8d2745] text-white shadow-md shadow-[#6b1d33]/30 scale-105' 
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 active:scale-95 cursor-pointer'
                    }`}
                  >
                    {m.substring(0,3).toUpperCase()}
                  </button>
                );
              })}
            </div>
          ) : (
            <div 
              ref={yearsContainerRef}
              className="grid grid-cols-4 gap-2 overflow-y-auto pr-1 my-2" 
              style={{ maxHeight: '200px', scrollbarWidth: 'thin', scrollbarColor: '#e2e8f0 transparent' }}
            >
              {Array.from({ length: 100 }, (_, i) => new Date().getFullYear() - 80 + i).map(year => {
                const isSelected = year === currentMonth.getFullYear();
                const isYearAfterMax = !!effectiveMaxDate && year > effectiveMaxDate.getFullYear();
                const isYearBeforeMin = !!effectiveMinDate && year < effectiveMinDate.getFullYear();
                const isYearDisabled = isYearAfterMax || isYearBeforeMin;
                return (
                  <button
                    key={year}
                    type="button"
                    disabled={isYearDisabled}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isYearDisabled) return;
                      let targetMonth = currentMonth.getMonth();
                      if (effectiveMaxDate && year === effectiveMaxDate.getFullYear() && targetMonth > effectiveMaxDate.getMonth()) {
                        targetMonth = effectiveMaxDate.getMonth();
                      }
                      if (effectiveMinDate && year === effectiveMinDate.getFullYear() && targetMonth < effectiveMinDate.getMonth()) {
                        targetMonth = effectiveMinDate.getMonth();
                      }
                      const newDate = new Date(year, targetMonth, 1);
                      setCurrentMonth(newDate);
                      setView(mode === 'month' ? 'months' : 'days');
                    }}
                    style={isYearDisabled ? { opacity: 0.3, cursor: 'not-allowed', pointerEvents: 'none', textDecoration: 'line-through' } : undefined}
                    className={`py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                      isYearDisabled
                        ? 'opacity-30 cursor-not-allowed text-slate-400 line-through pointer-events-none'
                        : isSelected 
                          ? 'selected-year bg-gradient-to-br from-[#6b1d33] to-[#8d2745] text-white shadow-md shadow-[#6b1d33]/30 scale-105' 
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {year}
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-3 pt-2 border-t border-slate-100 flex justify-between items-center px-1">
            <button
              type="button"
              onClick={handleTodaySelect}
              className="text-xs font-bold text-[#6b1d33] hover:text-[#8d2745] transition-colors"
            >
              {mode === 'month' ? 'Mes actual' : 'Hoy'}
            </button>
            <button
              type="button"
              onClick={() => {
                onChange('');
                setIsOpen(false);
              }}
              className="text-xs font-semibold text-red-500 hover:text-red-700 transition-colors"
            >
              Borrar
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-xs font-semibold text-slate-400 hover:text-slate-600 transition-colors"
            >
              Cerrar
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default AppleDatePicker;