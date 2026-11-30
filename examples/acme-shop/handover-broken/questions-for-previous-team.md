# Questions for the previous team

Only things the code cannot answer. Each has a one-line reason.

1. **Is `docker-compose.yml` what runs in production?** The repository has no other deployment description (docker-compose.yml:1-22).
2. **Where do the production values of `PAYMENT_API_KEY` and `PAYMENT_WEBHOOK_SECRET` live, and who can rotate them?** Only the names are in the repository (.env.example:4-5).
3. **Who owns the payment provider account and its dashboard login?** Refunds and disputes are handled there, not in this code.
4. **Are database backups taken, where, and has a restore ever been tested?** Nothing in the repository sets up backups.
5. **Were refunds ever issued by hand in the provider dashboard?** If so, `orders.status` may disagree with the provider for those orders.
6. **What happens to a payment that arrives after an order expired?** The code rejects that transition (app/orders/models.py:14-17); is there a manual process for it?
7. **Are migrations other than `001_init.sql` applied by hand anywhere?** Only one migration exists and it runs only on an empty database volume.
