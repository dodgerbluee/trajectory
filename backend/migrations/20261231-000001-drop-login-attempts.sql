-- Nothing read these rows, and each one kept a username and an address. users.failed_login_attempts does the locking.
DROP TABLE IF EXISTS login_attempts;
