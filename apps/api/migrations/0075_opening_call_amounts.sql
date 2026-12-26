-- اتصال بلا مبلغ لا يُعرف على ماذا أُكد، فصفره لا يساوي رصيداً ويُعاد
ALTER TABLE "opening_calls" ADD COLUMN "amount" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "opening_calls" ALTER COLUMN "amount" DROP DEFAULT;
