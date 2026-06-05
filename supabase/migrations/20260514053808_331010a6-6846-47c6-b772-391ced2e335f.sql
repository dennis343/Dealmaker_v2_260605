ALTER TABLE public.outreach_campaign_contacts REPLICA IDENTITY FULL;
ALTER TABLE public.deals REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.outreach_campaign_contacts;
ALTER PUBLICATION supabase_realtime ADD TABLE public.deals;