import { useId, useState, type KeyboardEvent } from 'react';
import styles from './TagInput.module.css';

interface TagInputProps {
  /** For the text box, so a label can name it. */
  id: string;
  tags: string[];
  onChange: (tags: string[]) => void;
  disabled?: boolean;
  placeholder?: string;
}

function TagInput({ id, tags, onChange, disabled = false, placeholder }: TagInputProps) {
  const hintId = useId();
  const [inputValue, setInputValue] = useState('');

  const addTyped = () => {
    const newTag = inputValue.trim();
    if (newTag && !tags.includes(newTag)) onChange([...tags, newTag]);
    setInputValue('');
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && inputValue.trim()) {
      e.preventDefault();
      addTyped();
    } else if (e.key === 'Backspace' && !inputValue && tags.length > 0) {
      // Remove last tag when backspace is pressed on empty input
      onChange(tags.slice(0, -1));
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    onChange(tags.filter(tag => tag !== tagToRemove));
  };

  return (
    <div className={styles.root}>
      <div className={styles.tags}>
        {tags.map((tag, index) => (
          <span key={index} className={styles.tagBadge}>
            {tag}
            {!disabled && (
              <button
                type="button"
                onClick={() => handleRemoveTag(tag)}
                className={styles.tagRemove}
                aria-label={`Remove ${tag}`}
              >
                ×
              </button>
            )}
          </span>
        ))}
        <input
          id={id}
          aria-describedby={hintId}
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          // So a tag typed just before Save isn't lost
          onBlur={addTyped}
          disabled={disabled}
          placeholder={tags.length === 0 ? placeholder : undefined}
          className={styles.field}
        />
      </div>
      <p id={hintId} className={styles.hint}>Press Enter to add a tag</p>
    </div>
  );
}

export default TagInput;
