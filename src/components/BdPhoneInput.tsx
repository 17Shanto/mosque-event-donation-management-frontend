interface BdPhoneInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}

/**
 * Strips non-digit characters and removes a pasted +880 / 880 prefix
 * so the input cleanly stores the subscriber digits after +880.
 */
export function sanitizeBdPhoneInput(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('880') && digits.length > 3) {
    digits = digits.slice(3);
  }
  return digits.slice(0, 11);
}

/**
 * Normalizes subscriber digits (accepting either 1XXXXXXXXX or 01XXXXXXXXX)
 * into full Bangladeshi E.164 format (+8801XXXXXXXXX).
 */
export function toE164BdPhone(localValue: string): string {
  const digits = sanitizeBdPhoneInput(localValue).replace(/^0+/, '');
  return digits ? `+880${digits}` : '';
}

export function isValidBdLocalPhone(localValue: string): boolean {
  const digits = sanitizeBdPhoneInput(localValue).replace(/^0+/, '');
  return /^1\d{9}$/.test(digits);
}

export function BdPhoneInput({
  id,
  value,
  onChange,
  required = true,
}: BdPhoneInputProps) {
  return (
    <div className="mt-1.5 flex min-h-[44px] w-full overflow-hidden rounded-lg border border-[#d6cfc2] bg-white focus-within:border-[#0f5132]">
      <span
        aria-hidden="true"
        className="flex shrink-0 items-center border-r border-[#e4dfd5] bg-[#f8f6f1] px-3 text-sm font-medium tabular-nums text-[#57534e] select-none"
      >
        +880
      </span>
      <input
        id={id}
        type="tel"
        inputMode="numeric"
        required={required}
        autoComplete="tel-national"
        value={value}
        onChange={(e) => onChange(sanitizeBdPhoneInput(e.target.value))}
        placeholder="1XXXXXXXXX"
        maxLength={11}
        className="min-h-[44px] min-w-0 flex-1 bg-transparent px-3.5 py-2.5 text-base tabular-nums text-[#18181b] placeholder:text-[#a8a29e] focus:outline-none sm:text-sm"
      />
    </div>
  );
}
