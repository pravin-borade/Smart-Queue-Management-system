-- CreateEnum
CREATE TYPE "Role" AS ENUM ('admin', 'operator');

-- CreateEnum
CREATE TYPE "Status" AS ENUM ('waiting', 'serving', 'completed', 'no_show');

-- CreateTable
CREATE TABLE "Counter" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "service" VARCHAR(80) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "nextSeq" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Counter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Staff" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "counterId" INTEGER,

    CONSTRAINT "Staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL,
    "staffId" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ticket" (
    "id" UUID NOT NULL,
    "counterId" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "service" TEXT NOT NULL,
    "name" TEXT,
    "mobile" VARCHAR(10),
    "pincode" VARCHAR(6),
    "status" "Status" NOT NULL DEFAULT 'waiting',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "calledAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "Ticket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Counter_service_key" ON "Counter"("service");

-- CreateIndex
CREATE UNIQUE INDEX "Staff_email_key" ON "Staff"("email");

-- CreateIndex
CREATE INDEX "Staff_counterId_idx" ON "Staff"("counterId");

-- CreateIndex
CREATE INDEX "Session_staffId_expiresAt_idx" ON "Session"("staffId", "expiresAt");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "Ticket_counterId_status_seq_idx" ON "Ticket"("counterId", "status", "seq");

-- CreateIndex
CREATE INDEX "Ticket_createdAt_idx" ON "Ticket"("createdAt");

-- CreateIndex
CREATE INDEX "Ticket_finishedAt_idx" ON "Ticket"("finishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_counterId_seq_key" ON "Ticket"("counterId", "seq");

-- AddForeignKey
ALTER TABLE "Staff" ADD CONSTRAINT "Staff_counterId_fkey" FOREIGN KEY ("counterId") REFERENCES "Counter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_counterId_fkey" FOREIGN KEY ("counterId") REFERENCES "Counter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Database-level guarantees alongside row locks in the service.
ALTER TABLE "Staff" ADD CONSTRAINT "Staff_role_counter_check"
  CHECK ((role='admin' AND "counterId" IS NULL) OR (role='operator' AND "counterId" IS NOT NULL));
ALTER TABLE "Counter" ADD CONSTRAINT "Counter_nonnegative_sequence" CHECK ("nextSeq">=0);
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_positive_seq" CHECK (seq>0);
CREATE UNIQUE INDEX "Ticket_one_serving_per_counter" ON "Ticket" ("counterId") WHERE status='serving';
CREATE UNIQUE INDEX "Ticket_one_active_per_customer" ON "Ticket" (mobile,name) WHERE status IN ('waiting','serving');
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_active_identity" CHECK (
  (status IN ('waiting','serving') AND name IS NOT NULL AND mobile IS NOT NULL AND pincode IS NOT NULL)
  OR (status IN ('completed','no_show') AND name IS NULL AND mobile IS NULL AND pincode IS NULL)
);
INSERT INTO "Counter"(name,service) VALUES
('Cash Deposit / Withdrawal','cash-deposit'),
('Passbook Update','passbook'),
('New Account Opening','account-opening'),
('Loan Enquiry & Application','loan-enquiry'),
('Customer Support / Complaints','complaints');
