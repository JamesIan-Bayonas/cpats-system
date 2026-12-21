ALTER TABLE `ReceivingReport`
  MODIFY COLUMN `condition` ENUM('Good', 'Damaged') NULL,
  MODIFY COLUMN `invoiceFilePath` VARCHAR(191) NULL,
  MODIFY COLUMN `asssetImageFilePath` VARCHAR(191) NULL;
