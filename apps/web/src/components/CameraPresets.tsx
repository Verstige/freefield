'use client';

export const CAMERA_PRESETS = [
  { id: 'static', label: 'Static Hold', badge: 'Anime', hint: 'Locked tripod frame' },
  { id: 'dolly_in', label: 'Dolly In', badge: 'Push', hint: 'Slow dramatic approach' },
  { id: 'orbit_left', label: 'Orbit Left', badge: '360°', hint: 'Hero reveal arc' },
  { id: 'pan_right', label: 'Whip Pan', badge: 'Kinetic', hint: 'High-energy sweep' },
  { id: 'crane_up', label: 'Crane Up', badge: 'Epic', hint: 'Rising establishing shot' },
  { id: 'handheld', label: 'Handheld', badge: 'Raw', hint: 'Subtle organic shake' },
] as const;

export function CameraPresets({
  value,
  onChange,
}: {
  value: string;
  onChange: (movement: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
      {CAMERA_PRESETS.map((preset) => {
        const active = value === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => onChange(preset.id)}
            className={`rounded-md border px-2.5 py-2 text-left transition-all ${
              active
                ? 'border-cyan/60 bg-cyan/12 shadow-[0_0_14px_rgba(0,229,255,0.12)]'
                : 'border-line bg-canvas/60 hover:border-line hover:bg-raise/70'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className={`text-xs font-medium ${active ? 'text-ink' : 'text-ink-2'}`}>
                {preset.label}
              </span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[9px] uppercase ${
                  active ? 'bg-cyan/20 text-cyan' : 'bg-raise text-ink-3'
                }`}
              >
                {preset.badge}
              </span>
            </div>
            <p className="mt-0.5 truncate text-[10px] text-ink-3">{preset.hint}</p>
          </button>
        );
      })}
    </div>
  );
}
