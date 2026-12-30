-- The four starting age groups wear the icons picked on 2026-12-28. A group given any other icon keeps it.
UPDATE "age_groups"
SET "icon" = CASE "icon"
	WHEN 'solar:backpack-linear' THEN 'tabler:lego-filled'
	WHEN 'hugeicons:cassette-tape' THEN 'tabler:device-gamepad-2-filled'
	WHEN 'iconoven:martini-glass' THEN 'iconaut:cocktail-solid'
	WHEN 'iconoven:coffee' THEN 'lucide-extended:coffee-filled'
END
WHERE "icon" IN ('solar:backpack-linear', 'hugeicons:cassette-tape', 'iconoven:martini-glass', 'iconoven:coffee');
