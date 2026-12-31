import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button as RadixButton, type ButtonProps as RadixButtonProps } from '@radix-ui/themes';
import styles from './Button.module.css';

interface ButtonLook {
  children: ReactNode;
  /** Ghost is for deleting from inside a form, before the buttons that close it. */
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
}

type ButtonProps = ButtonLook & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color'>;

const VARIANTS: Record<
  NonNullable<ButtonLook['variant']>,
  Pick<RadixButtonProps, 'variant' | 'color' | 'highContrast'>
> = {
  // White in the dark theme, near black in the light one. The accent is for links and charts.
  primary: { variant: 'solid', color: 'gray', highContrast: true },
  secondary: { variant: 'soft', color: 'gray', highContrast: true },
  danger: { variant: 'solid', color: 'red' },
  ghost: { variant: 'ghost', color: 'red' },
};

const SIZES = { sm: '2', md: '2', lg: '3' } as const;

function look({ variant = 'primary', size = 'md', fullWidth, className }: Omit<ButtonLook, 'children'> & { className?: string }) {
  return {
    ...VARIANTS[variant],
    size: SIZES[size],
    className: [styles.root, variant === 'ghost' && styles.ghost, variant === 'danger' && styles.danger, fullWidth && styles.fullWidth, className].filter(Boolean).join(' '),
  };
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { children, variant, size, fullWidth, className, ...props },
  ref
) {
  return (
    <RadixButton ref={ref} {...look({ variant, size, fullWidth, className })} {...props}>
      {children}
    </RadixButton>
  );
});

interface LinkButtonProps extends ButtonLook {
  to: string;
  state?: unknown;
  className?: string;
  'aria-label'?: string;
}

/** A link that looks like a button. Use it whenever pressing goes to another page. */
export function LinkButton({ children, to, state, variant, size, fullWidth, className, ...props }: LinkButtonProps) {
  return (
    <RadixButton asChild {...look({ variant, size, fullWidth, className })}>
      <Link to={to} state={state} {...props}>
        {children}
      </Link>
    </RadixButton>
  );
}

export default Button;
