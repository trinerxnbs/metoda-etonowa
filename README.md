# Level Up System

Aplikacja do prowadzenia systemu punktowego z logowaniem nazwą użytkownika i hasłem oraz synchronizacją Supabase.

## Uruchomienie

1. W Supabase Dashboard otwórz **SQL Editor** i uruchom [supabase.sql](./supabase.sql).
2. Uruchom aplikację przez lokalny serwer HTTP, np. Live Server.
3. Zarejestruj konto nazwą użytkownika i hasłem.

Dane są synchronizowane w Supabase. Hasła są haszowane bcrypt, a tabele danych nie są dostępne bezpośrednio dla klienta (klient korzysta z funkcji SQL).
