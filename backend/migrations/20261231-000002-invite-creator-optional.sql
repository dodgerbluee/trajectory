-- Deleting a user clears this column, which NOT NULL refused, so anyone who had made an invite couldn't be deleted.
ALTER TABLE family_invites ALTER COLUMN created_by DROP NOT NULL;
