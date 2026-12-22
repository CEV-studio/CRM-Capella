-- Le trigger adv_notification_guard s'exécute avec les droits de l'appelant,
-- y compris lorsque le serveur réserve puis confirme une notification.
-- BYPASSRLS ne donne pas le droit d'exécuter cette vérification.
grant execute on function private.is_adv_account() to service_role;
