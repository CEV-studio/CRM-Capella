-- Operation reserved for the production database, after domain verification.
select cron.schedule('atlas-delivery-v1','* * * * *','select private.atlas_tick()');
