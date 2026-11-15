-- 08 · Rol dueño. En archivo aparte: un valor nuevo de enum no se puede usar en la misma transacción.
alter type public.rol_app add value if not exists 'dueno';
