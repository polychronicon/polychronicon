import { forwardRef, type TextareaHTMLAttributes } from 'react';

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange'> & { value: string; onRename: (title: string) => void };

/** The field for a title. It stays one line of text, but a long title goes on below instead of out of sight (`.title-field`). */
export const TitleField = forwardRef<HTMLTextAreaElement, Props>(({ className = '', onRename, onKeyDown, ...rest }, ref) => (
  <textarea
    ref={ref}
    rows={1}
    className={`title-field ${className}`}
    onChange={(e) => onRename(e.target.value.replace(/[\r\n]+/g, ' '))}
    onKeyDown={(e) => {
      onKeyDown?.(e);
      if (e.key === 'Enter') e.preventDefault();
    }}
    {...rest}
  />
));
