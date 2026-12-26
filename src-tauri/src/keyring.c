#include <libsecret/secret.h>

// Only the profile is searchable. The entire login list is a single secret.
static const SecretSchema schema = {
    .name = "dev.ftorium.browser.Logins",
    .flags = SECRET_SCHEMA_NONE,
    .attributes = {{"profile", SECRET_SCHEMA_ATTRIBUTE_STRING}, {NULL, 0}}
};

// Distinguish an empty collection from a locked, duplicate or unreadable item.
// The caller owns *out and must release it with secret_password_free.
int ftorium_read_logins(const char *profile, char **out, gsize *len) {
    g_autoptr(GError) error = NULL;
    GList *items = secret_password_search_sync(&schema,
        SECRET_SEARCH_ALL | SECRET_SEARCH_UNLOCK | SECRET_SEARCH_LOAD_SECRETS,
        NULL, &error, "profile", profile, NULL);
    *out = NULL;
    if (!items) return error == NULL;
    if (!error && !items->next) {
        SecretValue *value = secret_retrievable_retrieve_secret_sync(
            SECRET_RETRIEVABLE(items->data), NULL, &error);
        if (value) *out = secret_value_unref_to_password(value, len);
    }
    g_list_free_full(items, g_object_unref);
    return *out != NULL;
}

int ftorium_write_logins(const char *profile, const char *json) {
    g_autoptr(GError) error = NULL;
    if (!json)
        return secret_password_clear_sync(&schema, NULL, &error, "profile", profile, NULL);
    return secret_password_store_sync(&schema, SECRET_COLLECTION_DEFAULT,
        "ftorium — Passwords", json, NULL, &error, "profile", profile, NULL);
}
