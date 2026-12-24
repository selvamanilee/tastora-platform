-- On their own, because a new enum value cannot be used in the transaction that adds it.
ALTER TYPE "role_name" ADD VALUE 'operations_manager' BEFORE 'admin';
ALTER TYPE "role_name" ADD VALUE 'finance_manager' BEFORE 'admin';
ALTER TYPE "order_actor" ADD VALUE 'staff' BEFORE 'system';
