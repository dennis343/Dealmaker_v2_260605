
UPDATE public.feedback_items
SET status = 'awaiting_user_check',
    admin_response = 'Behoben in v0.654: OpenAI Realtime API auf das neue GA-Endpoint /v1/realtime/calls umgestellt. Bitte erneut testen.'
WHERE id = 'c62e11ae-fd9a-41b2-8fe5-9cd67f1ee053';

UPDATE public.feedback_items
SET status = 'awaiting_user_check',
    admin_response = 'Verbessert in v0.654: Aufgabenliste zeigt jetzt standardmäßig nur deine eigenen Aufgaben (Toggle „Nur meine"), erledigte können ausgeblendet werden. Erledigte sind durchgestrichen und abgesetzt, Status-Badges sind farblich klar unterscheidbar.'
WHERE id = 'ef9833b9-56d3-40ed-878c-6099963156e3';
