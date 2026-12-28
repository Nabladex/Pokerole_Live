import {
  useRef,
  type ButtonHTMLAttributes,
  type ChangeEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import {
  IconButton,
  type IconButtonBreakpoint,
  type IconButtonLabelMode,
} from './IconButton';

export interface FileUploadButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'onChange'> {
  /** Accepted file types forwarded to the hidden `<input type="file">`. */
  accept?: string;
  /** Allows selecting multiple files when true. */
  multiple?: boolean;
  /** Native change handler called before the file input value is reset. */
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  /** Convenience handler invoked with the selected file and FileList when a file is chosen. */
  onFileSelect?: (file: File, files: FileList) => void;
  /** Optional icon that switches the trigger to `IconButton` when paired with `label`. */
  icon?: ReactNode;
  /** Accessible/visible label for `IconButton` mode when paired with `icon`. */
  label?: string;
  /** Label visibility mode forwarded to `IconButton` when `icon` and `label` are provided. */
  labelMode?: IconButtonLabelMode;
  /** Breakpoint forwarded to `IconButton` when `labelMode="responsive"`. */
  labelBreakpoint?: IconButtonBreakpoint;
  /** Optional CSS classes for the `IconButton` label `<span>`. */
  labelClassName?: string;
}

/**
 * Accessible file upload button primitive conforming to WCAG 2.2 SC 2.1.1, 2.4.3, 2.4.7, and 2.4.11.
 * Pairs a native focusable button (or `IconButton`) with a programmatic hidden file input
 * (`className="hidden"`, `tabIndex={-1}`, `aria-hidden="true"`) and resets `event.target.value`
 * after selection so repeated picks of the same file fire `onChange`.
 */
export function FileUploadButton({
  accept,
  multiple,
  disabled,
  onChange,
  onFileSelect,
  onClick,
  icon,
  label,
  labelMode = 'icon-only',
  labelBreakpoint = 'sm',
  labelClassName,
  className,
  children,
  ...buttonProps
}: FileUploadButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleButtonClick = (event: MouseEvent<HTMLButtonElement>) => {
    onClick?.(event);
    if (event.defaultPrevented || disabled) return;
    inputRef.current?.click();
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    const firstFile = files?.[0];
    onChange?.(event);
    if (firstFile && files) {
      onFileSelect?.(firstFile, files);
    }
    event.target.value = '';
  };

  const { 'aria-label': ariaLabel, ...iconButtonRest } = buttonProps;

  return (
    <>
      {icon !== undefined && label ? (
        <IconButton
          {...iconButtonRest}
          type="button"
          label={label}
          icon={icon}
          labelMode={labelMode}
          labelBreakpoint={labelBreakpoint}
          labelClassName={labelClassName}
          disabled={disabled}
          className={className}
          onClick={handleButtonClick}
        >
          {children}
        </IconButton>
      ) : (
        <button
          {...buttonProps}
          aria-label={ariaLabel}
          type="button"
          disabled={disabled}
          className={className ? `pr-target-min ${className}` : 'pr-target-min'}
          onClick={handleButtonClick}
        >
          {children}
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={handleInputChange}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
      />
    </>
  );
}
