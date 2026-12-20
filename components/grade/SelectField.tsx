'use client';
/* Custom dropdown select built on Base UI, styled in Easecan's warm paper, ink, and oat language instead of the
   browser's native blue <select> popup. */
import { Select } from '@base-ui/react/select';
import Ico from '@/components/icons';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

export default function SelectField<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: SelectOption<T>[];
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <Select.Root<T>
      items={options}
      value={value}
      modal={false}
      onValueChange={v => { if (v !== null) onChange(v); }}
    >
      <Select.Trigger className={`g-sel-trigger${className ? ` ${className}` : ''}`} aria-label={label}>
        <Select.Value className="g-sel-val" />
        <Select.Icon className="g-sel-ico"><Ico n="chevronDown" s={15} /></Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner className="g-sel-pos" sideOffset={6} align="end" alignItemWithTrigger={false}>
          <Select.Popup className="g-sel-pop">
            <Select.List className="g-sel-list">
              {options.map(opt => (
                <Select.Item key={opt.value} value={opt.value} className="g-sel-item">
                  <Select.ItemText>{opt.label}</Select.ItemText>
                  <Select.ItemIndicator className="g-sel-chk"><Ico n="check" s={15} /></Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
