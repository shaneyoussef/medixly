-- Supabase's linter flagged the chat history trigger function as having a
-- mutable search_path. Pin it, like every other function here.
alter function public.reject_chat_message_rewrite() set search_path = public, pg_catalog;
