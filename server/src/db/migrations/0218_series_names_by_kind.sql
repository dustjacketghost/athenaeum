DROP INDEX "book_series_normalized_name_kind_uidx";--> statement-breakpoint
DROP INDEX "book_series_normalized_name_variant_uidx";--> statement-breakpoint
CREATE UNIQUE INDEX "book_series_normalized_name_kind_variant_uidx" ON "book_series" USING btree ("normalized_name","kind","name_variant");