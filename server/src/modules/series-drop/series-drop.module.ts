import { Module } from '@nestjs/common';

import { AchievementModule } from '../achievement/achievement.module';
import { AppSettingsModule } from '../app-settings/app-settings.module';
import { BookModule } from '../book/book.module';
import { LibraryModule } from '../library/library.module';
import { NewReleasesModule } from '../new-releases/new-releases.module';
import { UserBookStatusModule } from '../user-book-status/user-book-status.module';
import { SeriesDropController } from './series-drop.controller';
import { SeriesDropRepository } from './series-drop.repository';
import { SeriesDropService } from './series-drop.service';

@Module({
  imports: [AchievementModule, AppSettingsModule, BookModule, LibraryModule, NewReleasesModule, UserBookStatusModule],
  controllers: [SeriesDropController],
  providers: [SeriesDropRepository, SeriesDropService],
})
export class SeriesDropModule {}
