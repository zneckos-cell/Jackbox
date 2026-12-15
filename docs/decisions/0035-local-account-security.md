# ADR 0035 · Lokal kontosäkerhet

**FÖRSLAG**, 2026-12-15. Utöka det lokala kontokontraktet med lösenordsbyte och bekräftat adressbyte.

## Beslut och konsekvenser

* En inloggad användare måste ange nuvarande lösenord. Adaptern verifierar det med en separat kortlivad SDK-session och jämför kontoidentiteten. Den separata sessionen loggas ut lokalt.
* Efter lösenordsbyte begärs global utloggning. Serverns egna sessioner spärras även när leverantörens utloggning misslyckas. Användaren behöver logga in igen.
* Adressbyte använder leverantörens e-postbekräftelse och PKCE. Servern tillåter ett väntande byte per session i 15 minuter. Återgången kräver samma inloggade session och verifierad kontoidentitet. Ett misslyckat kodutbyte spärrar sessionen.
* Flödena kräver riktig lokal Auth och e-postprovning före leverans. Leverantörens inställningar för bekräftelse av gammal och ny adress måste verifieras i den miljön.

## Källor

* [Supabase updateUser](https://supabase.com/docs/reference/javascript/auth-updateuser)
* [Supabase lösenordssäkerhet](https://supabase.com/docs/guides/auth/password-security)
* [Lokal Auth-konfiguration](https://supabase.com/docs/guides/local-development/cli/config)
