CREATE TABLE `ClearanceRead` (
  `userId` VARCHAR(191) NOT NULL,
  `requestId` VARCHAR(191) NOT NULL,
  `version` VARCHAR(100) NOT NULL,
  `viewedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`userId`, `requestId`, `version`),
  INDEX `ClearanceRead_requestId_idx` (`requestId`),
  CONSTRAINT `ClearanceRead_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `ClearanceRead_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `PurchaseRequest`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
