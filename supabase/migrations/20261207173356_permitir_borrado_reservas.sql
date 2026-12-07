-- La política RLS de reservas exige un perfil activo para borrar filas.
GRANT DELETE ON TABLE public.reservas TO authenticated;
