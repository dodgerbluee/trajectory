import { ReactNode, ButtonHTMLAttributes } from 'react';
import { Button as RadixButton, type ButtonProps as RadixButtonProps } from '@radix-ui/themes';
import styles from './Button.module.css';

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color'> {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'tertiary' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
}

const VARIANTS: Record<
  NonNullable<ButtonProps['variant']>,
  Pick<RadixButtonProps, 'variant' | 'color' | 'highContrast'>
> = {
  primary: { variant: 'solid' },
  secondary: { variant: 'surface', color: 'gray', highContrast: true },
  tertiary: { variant: 'soft', color: 'gray', highContrast: true },
  danger: { variant: 'soft', color: 'red' },
};

const SIZES = { sm: '2', md: '2', lg: '3' } as const;

function Button({
  children,
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
  ...props
}: ButtonProps) {
  return (
    <RadixButton
      {...VARIANTS[variant]}
      size={SIZES[size]}
      className={[styles.root, fullWidth && styles.fullWidth, className].filter(Boolean).join(' ')}
      {...props}
    >
      {children}
    </RadixButton>
  );
}

export default Button;
