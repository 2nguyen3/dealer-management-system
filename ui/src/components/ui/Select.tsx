import {
  forwardRef,
  Fragment,
  useEffect,
  useId,
  useRef,
  useState,
  type SelectHTMLAttributes,
} from 'react'
import { cn } from '@/lib/utils'
import { Label } from '../shadcn/label'
import {
  Select as SelectRoot,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '../shadcn/select'

export interface SelectOption {
  value: string | number
  label: string
  disabled?: boolean
  separatorBefore?: boolean
}

export interface SelectProps extends Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  'size'
> {
  label?: string
  options: SelectOption[]
  error?: string
  helperText?: string
  placeholder?: string
  contentClassName?: string
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  function Select(
    {
      label,
      options,
      error,
      helperText,
      id,
      className = '',
      required,
      placeholder,
      contentClassName,
      value,
      defaultValue,
      disabled,
      onChange,
      onInvalid,
      style,
      ...props
    },
    ref,
  ) {
    const generatedId = useId()
    const selectId = id || `select-${generatedId}`
    const errorId = selectId && error ? `${selectId}-error` : undefined
    const helperId = selectId && helperText ? `${selectId}-helper` : undefined
    const nativeRef = useRef<HTMLSelectElement>(null)
    const triggerRef = useRef<HTMLButtonElement>(null)
    const resetting = useRef(false)
    const [localValue, setLocalValue] = useState(() =>
      String(defaultValue ?? (placeholder ? '' : (options[0]?.value ?? ''))),
    )
    const currentValue = String(value ?? localValue)
    let selectedIndex = options.findIndex(
      (option) => String(option.value) === currentValue,
    )
    if (selectedIndex < 0 && !placeholder) {
      selectedIndex = options.findIndex((option) => !option.disabled)
    }
    const selected = options[selectedIndex]
    const describedBy =
      [props['aria-describedby'], errorId || helperId]
        .filter(Boolean)
        .join(' ') || undefined

    useEffect(() => {
      const native = nativeRef.current
      const form = native?.form
      if (!native || !form) return
      const reset = () => {
        resetting.current = true
        queueMicrotask(() => {
          resetting.current = false
          if (value === undefined) setLocalValue(native.value)
        })
      }
      form.addEventListener('reset', reset, true)
      return () => form.removeEventListener('reset', reset, true)
    }, [value, props.form])

    return (
      <div
        onChangeCapture={(event) => {
          // Radix also renders a nameless form select; only our native bridge
          // may notify parent forms, with the original (not menu-internal) value.
          if (
            event.target instanceof HTMLSelectElement &&
            event.target !== nativeRef.current
          ) {
            event.stopPropagation()
          }
        }}
        className={cn(
          'form-field grid min-w-0 gap-1.5',
          error && 'form-field--error',
        )}
      >
        {label && (
          <Label
            htmlFor={selectId}
            className="text-[12.5px] font-semibold text-muted-foreground"
          >
            {label}{' '}
            {required && (
              <span className="text-destructive" aria-hidden="true">
                *
              </span>
            )}
          </Label>
        )}
        <select
          {...props}
          ref={(node) => {
            nativeRef.current = node
            if (typeof ref === 'function') return ref(node)
            if (ref) ref.current = node
          }}
          id={`${selectId}-native`}
          data-slot="select-native-bridge"
          aria-hidden="true"
          aria-label={undefined}
          aria-labelledby={undefined}
          tabIndex={-1}
          autoFocus={false}
          style={{
            position: 'absolute',
            width: 1,
            height: 1,
            padding: 0,
            border: 0,
            overflow: 'hidden',
            clipPath: 'inset(50%)',
            whiteSpace: 'nowrap',
          }}
          value={value}
          defaultValue={
            value === undefined
              ? (defaultValue ?? (placeholder ? '' : undefined))
              : undefined
          }
          disabled={disabled}
          required={required}
          onChange={(event) => {
            if (value === undefined) setLocalValue(event.currentTarget.value)
            onChange?.(event)
          }}
          onFocus={() => triggerRef.current?.focus()}
          onInvalid={(event) => {
            onInvalid?.(event)
            if (!event.defaultPrevented) {
              event.preventDefault()
              triggerRef.current?.focus()
            }
          }}
        >
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {options.map((opt, index) => (
            <option key={index} value={opt.value} disabled={opt.disabled}>
              {opt.label}
            </option>
          ))}
        </select>
        <SelectRoot
          dir={
            props.dir === 'rtl' ||
            (!props.dir && document.documentElement.dir === 'rtl')
              ? 'rtl'
              : 'ltr'
          }
          value={selectedIndex < 0 ? '' : `option-${selectedIndex}`}
          disabled={disabled}
          onValueChange={(next) => {
            const option = options[Number(next.slice('option-'.length))]
            const native = nativeRef.current
            if (!option || !native || disabled || resetting.current) return
            // Dispatch through the real select so callers keep native event targets.
            native.value = String(option.value)
            native.dispatchEvent(new Event('change', { bubbles: true }))
          }}
        >
          <SelectTrigger
            ref={triggerRef}
            id={selectId}
            className={cn('w-full text-start', className)}
            style={style}
            aria-label={props['aria-label']}
            aria-labelledby={props['aria-labelledby']}
            aria-invalid={error ? true : props['aria-invalid']}
            aria-describedby={describedBy}
            aria-required={required}
            autoFocus={props.autoFocus}
            tabIndex={props.tabIndex}
            title={props.title}
          >
            <SelectValue placeholder={placeholder}>
              {selected?.label}
            </SelectValue>
          </SelectTrigger>
          <SelectContent
            position="popper"
            align="start"
            collisionPadding={8}
            className={contentClassName}
          >
            {options.map((option, index) => (
              <Fragment key={index}>
                {option.separatorBefore && <SelectSeparator />}
                <SelectItem
                  value={`option-${index}`}
                  disabled={option.disabled}
                >
                  {option.label}
                </SelectItem>
              </Fragment>
            ))}
          </SelectContent>
        </SelectRoot>
        {error && (
          <p id={errorId} className="text-xs text-destructive" role="alert">
            {error}
          </p>
        )}
        {helperText && !error && (
          <p id={helperId} className="text-xs text-muted-foreground">
            {helperText}
          </p>
        )}
      </div>
    )
  },
)
