// "Manage categories": add, rename and delete [R9.2 to R9.5]. Deleting asks first and says how many subscriptions
// (active and cancelled) will become Uncategorized. No subscription is ever deleted by this dialog.

import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { countAffected, MAX_CATEGORY_NAME_LENGTH } from '../domain/categories.ts';
import type { Category, Subscription } from '../domain/types.ts';
import { countOf } from '../ui/format.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { Modal } from './Modal.tsx';

interface CategoryManagerProps {
  categories: readonly Category[];
  subscriptions: readonly Subscription[];
  /** Each returns an error message, or null when it worked. */
  onAdd: (name: string) => string | null;
  onRename: (id: string, name: string) => string | null;
  onDelete: (id: string) => string | null;
  onClose: () => void;
}

function CategoryItem({ category, affected, onRename, onAskDelete }: {
  category: Category;
  affected: number;
  onRename: (id: string, name: string) => string | null;
  onAskDelete: (category: Category) => void;
}) {
  const [name, setName] = useState(category.name);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const changed = name !== category.name;

  const save = (event: FormEvent) => {
    event.preventDefault();
    setError(onRename(category.id, name));
  };

  return (
    <li className="manage-item">
      <form className="manage-item-row" onSubmit={save} noValidate>
        <div className="field">
          <label htmlFor={id} className="visually-hidden">
            Name of category {category.name}
          </label>
          <input
            id={id}
            type="text"
            value={name}
            maxLength={MAX_CATEGORY_NAME_LENGTH + 10}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            autoComplete="off"
          />
        </div>
        <button type="submit" className="btn btn-small" disabled={!changed} aria-label={`Rename ${category.name}`}>
          Rename
        </button>
        <button type="button" className="btn btn-small" onClick={() => onAskDelete(category)} aria-label={`Delete category ${category.name}`}>
          Delete
        </button>
      </form>
      <span className="muted small">{countOf(affected, 'subscription')}</span>
      {error ? (
        <span id={`${id}-error`} className="field-error" role="alert">
          {error}
        </span>
      ) : null}
    </li>
  );
}

export function CategoryManager({ categories, subscriptions, onAdd, onRename, onDelete, onClose }: CategoryManagerProps) {
  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const addId = useId();

  const add = (event: FormEvent) => {
    event.preventDefault();
    const problem = onAdd(newName);
    setAddError(problem);
    if (!problem) setNewName('');
  };

  const affectedBy = (c: Category) => countAffected(subscriptions, c.id);

  return (
    <>
      <Modal title="Manage categories" onClose={onClose} initialFocusId={addId}>
        <form className="form" onSubmit={add} noValidate>
          <div className="field">
            <label htmlFor={addId}>New category</label>
            <input
              id={addId}
              type="text"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                setAddError(null);
              }}
              aria-invalid={addError ? true : undefined}
              aria-describedby={addError ? `${addId}-error` : undefined}
              autoComplete="off"
            />
            {addError ? (
              <span id={`${addId}-error`} className="field-error" role="alert">
                {addError}
              </span>
            ) : null}
          </div>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary">
              Add category
            </button>
          </div>
        </form>

        {categories.length === 0 ? (
          <p className="empty">No categories yet.</p>
        ) : (
          <ul className="manage-list" aria-label="Categories">
            {categories.map((category) => (
              <CategoryItem key={category.id} category={category} affected={affectedBy(category)} onRename={onRename} onAskDelete={setDeleting} />
            ))}
          </ul>
        )}
        <p className="muted small">
          Subscriptions without a category are shown as Uncategorized. That name is reserved and cannot be renamed or deleted.
        </p>
      </Modal>

      {deleting ? (
        <ConfirmDialog
          title={`Delete category "${deleting.name}"?`}
          message={
            affectedBy(deleting) === 0
              ? 'No subscriptions use this category.'
              : `${countOf(affectedBy(deleting), 'subscription')} will become Uncategorized. None will be deleted.`
          }
          detail="Spending totals do not change."
          confirmLabel="Delete category"
          danger
          fallbackFocusId={addId}
          onConfirm={() => {
            const problem = onDelete(deleting.id);
            if (!problem) setDeleting(null);
            return problem;
          }}
          onCancel={() => setDeleting(null)}
        />
      ) : null}
    </>
  );
}
