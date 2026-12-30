import { useCallback, useState } from 'react';
import type { CreatePersonInput, Gender, Person } from '@shared/types/api';
import { personProblems } from '@lib/validation';

/** As typed, so half-written numbers survive. */
interface PersonFormData {
  name: string;
  date_of_birth: string;
  gender: Gender;
  notes: string;
  due_date: string;
  birth_weight: string;
  birth_weight_ounces: string;
  birth_height: string;
}

const day = (date: string | null | undefined) => date?.split('T')[0] ?? '';
const text = (value: number | null | undefined) => value?.toString() ?? '';
const number = (value: string) => (value.trim() === '' ? null : Number(value));

/** The add and edit person forms: what was typed, what is wrong with it, and what to send. */
export function usePersonFormState(person?: Person) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formData, setFormData] = useState<PersonFormData>(() => ({
    name: person?.name ?? '',
    date_of_birth: day(person?.date_of_birth),
    gender: person?.gender ?? 'male',
    notes: person?.notes ?? '',
    due_date: day(person?.due_date),
    birth_weight: text(person?.birth_weight),
    birth_weight_ounces: text(person?.birth_weight_ounces),
    birth_height: text(person?.birth_height),
  }));

  const updateField = useCallback(<K extends keyof PersonFormData>(key: K, value: PersonFormData[K]) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  }, []);

  /** Marks what is wrong and returns whether it can be saved. */
  const validate = (): boolean => {
    const found = personProblems(formData);
    setErrors(found);
    return Object.keys(found).length === 0;
  };

  /** Blank fields are sent as null, which clears them. */
  const toPayload = (): CreatePersonInput => ({
    name: formData.name.trim(),
    date_of_birth: formData.date_of_birth,
    gender: formData.gender,
    notes: formData.notes.trim() || null,
    due_date: formData.due_date || null,
    birth_weight: number(formData.birth_weight),
    birth_weight_ounces: number(formData.birth_weight_ounces),
    birth_height: number(formData.birth_height),
  });

  return { formData, updateField, errors, validate, toPayload };
}
