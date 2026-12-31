import type { Translate } from './index';
// 章节随探索窗口按需加载。
export const chapters = (t: Translate) =>
  [
    [
      'desktop',
      t('guide.chapter.meetYourDesktop'),
      'apps',
      t('guide.chapter.openApplicationsFromTheDockSearch'),
      t('guide.chapter.dragTheTitleBarToMove'),
      t('guide.chapter.openControlCenterAtTheTop'),
    ],
    [
      'personal',
      t('guide.chapter.personalizeYourDesktop'),
      'wallpaper',
      t('guide.chapter.openAWallpaperAndApplyIt'),
      t('guide.chapter.rightClickTheDesktopToAdd'),
    ],
    [
      'widgets',
      t('guide.chapter.widgetsAndSidebar'),
      'widgets',
      t('guide.chapter.previewDifferentWidgetSizesAndClick'),
      t('guide.chapter.chooseACityInWeatherChange'),
      t('guide.chapter.takeNotesAndDoCalculationsControl'),
      t('guide.chapter.turnThePageToReadPoetry'),
    ],
    [
      'sound',
      t('guide.chapter.musicAndRadio'),
      'music',
      t('guide.chapter.findAndPlayASongBrowse'),
      t('guide.chapter.forAChangeChooseAStation'),
    ],
    [
      'work',
      t('guide.chapter.notesAndProductivity'),
      'notes',
      t('guide.chapter.createANoteWithTodayS'),
      t('guide.chapter.checkDatesInCalendarAndCompare'),
    ],
    [
      'files',
      t('guide.chapter.filesAndPreview'),
      'preview',
      t('guide.chapter.openLocalFilesFromFileOr'),
      t('guide.chapter.doubleClickAnImageToSwitch'),
      t('guide.chapter.tryAudioVideoMarkdownCodeArchives'),
      t('guide.chapter.pressIForFileInfoB'),
    ],
    [
      'tools',
      t('guide.chapter.utilities'),
      'tools',
      t('guide.chapter.searchToolsByNameAndStar'),
      t('guide.chapter.formatJsonCompareTextOrJson'),
      t('guide.chapter.convertColorsGenerateAQrCode'),
    ],
    [
      'sites',
      t('guide.chapter.bookmarksAndSites'),
      'explore',
      t('guide.chapter.browseByCategoryOrSearchClick'),
      t('guide.chapter.toAddACustomUrlOpen'),
    ],
    [
      'chat',
      t('guide.chapter.chatRoom'),
      'chat',
      t('guide.chapter.signInToViewPublicMessages'),
      t('guide.chapter.unreadNotificationsContinueOnTheDesktop'),
    ],
    [
      'camera',
      t('guide.chapter.camerasAndDevices'),
      'camera',
      t('guide.chapter.chooseAnAuthorizedDeviceToWatch'),
      t('guide.chapter.usePictureInPictureOrAdd'),
    ],
    [
      'sync',
      t('guide.chapter.accountAndCloudSync'),
      'settings',
      t('guide.chapter.signInWithEmailInSettings'),
      t('guide.chapter.enableLayoutSyncAndSignIn'),
      t('guide.chapter.layoutSyncExcludesLocalDocumentsAnd'),
    ],
    [
      'tips',
      t('guide.chapter.shortcutsAndTips'),
      'apps',
      t('guide.chapter.browseShortcutsAndGesturesForOrganizing'),
    ],
  ] as const;

// 每条依次为操作名称、按键或手势、适用条件与效果。速查页和章节搜索共用这些内容。
export const shortcutGroups = (t: Translate) =>
  [
    [
      'desktop',
      t('guide.chapter.desktop'),
      [
        [
          t('guide.chapter.moveIconsWithTheKeyboard'),
          t('guide.chapter.spaceArrowsEnter'),
          t('guide.chapter.tabToAnIconPressSpace'),
        ],
        [t('guide.chapter.rename'), 'F2', t('guide.chapter.focusALinkOrFolderTo')],
        [
          t('guide.chapter.openContextMenu'),
          'Shift + F10',
          t('guide.chapter.focusADesktopItemToOpen'),
        ],
        [
          t('guide.chapter.switchDesktopPages'),
          '← / →',
          t('guide.chapter.useLeftAndRightArrowsOn'),
        ],
      ],
    ],
    [
      'apps',
      t('guide.chapter.applications'),
      [
        [
          t('guide.chapter.launchByPinyin'),
          'jsq → Enter',
          t('guide.chapter.typeJsqForCalculatorGjFor'),
        ],
        [t('guide.chapter.navigateResults'), '↑ / ↓', t('guide.chapter.inSearchPressOrToSelect')],
        [
          t('guide.chapter.clearOrExitSearch'),
          'Esc',
          t('guide.chapter.clearTheQueryFirstPressAgain'),
        ],
      ],
    ],
    [
      'preview',
      t('guide.chapter.preview'),
      [
        [t('guide.chapter.showFileInfo'), 'I', t('guide.chapter.withAFileOpenPressI')],
        [t('guide.chapter.showFileList'), 'B', t('guide.chapter.withMultipleFilesOpenPressB')],
        [t('guide.chapter.browseImages'), '← / →', t('guide.chapter.openSeveralImagesAndClickThe')],
        [
          t('guide.chapter.inspectImageDetails'),
          t('guide.chapter.doubleClickImage'),
          t('guide.chapter.switchBetweenActualSizeAndFit'),
        ],
        [
          t('guide.chapter.continuousZoom'),
          t('guide.chapter.ctrlWheel'),
          t('guide.chapter.pointAtTheImageHoldCtrl'),
        ],
        [
          t('guide.chapter.readPdfsPageByPage'),
          'Page Up / Page Down',
          t('guide.chapter.selectSinglePageModeAndClick'),
        ],
      ],
    ],
    [
      'notes',
      t('guide.chapter.notes'),
      [
        [t('guide.chapter.boldText'), 'Ctrl / ⌘ + B', t('guide.chapter.selectTextInTheEditorAnd')],
        [
          t('guide.chapter.italicizeText'),
          'Ctrl / ⌘ + I',
          t('guide.chapter.selectABookTitleOrQuotation'),
        ],
        [
          t('guide.chapter.crossOffCompletedTasks'),
          'Ctrl / ⌘ + Shift + X',
          t('guide.chapter.selectACompletedLineAndApply'),
        ],
        [t('guide.chapter.previewFormatting'), 'Esc', t('guide.chapter.leaveEditingModeToSeeThe')],
      ],
    ],
    [
      'tools',
      t('guide.chapter.tools'),
      [
        [
          t('guide.chapter.findToolsOrActions'),
          'Ctrl / ⌘ + K',
          t('guide.chapter.focusSearchInToolsIfThe'),
        ],
        [
          t('guide.chapter.openFirstResult'),
          'Enter',
          t('guide.chapter.searchForCompressAndPressEnter'),
        ],
        [
          t('guide.chapter.fineTuneColor'),
          t('guide.chapter.arrowKeys'),
          t('guide.chapter.focusTheColorAreaUseAnd'),
        ],
        [
          t('guide.chapter.adjustColorQuickly'),
          t('guide.chapter.shiftArrows'),
          t('guide.chapter.changeTheValueInTenPoint'),
        ],
      ],
    ],
    [
      'calculator',
      t('guide.chapter.calculator'),
      [
        [
          t('guide.chapter.keyboardCalculations'),
          '12 * 8 → =',
          t('guide.chapter.typeTheExpressionAndPressEquals'),
        ],
        [
          t('guide.chapter.correctLastDigit'),
          'Backspace',
          t('guide.chapter.backspaceOneDigitAtATime'),
        ],
        [
          t('guide.chapter.clearCalculation'),
          'Delete / Esc',
          t('guide.chapter.focusCalculatorAndClearEverythingTo'),
        ],
      ],
    ],
    [
      'clock',
      t('guide.chapter.worldClock'),
      [
        [t('guide.chapter.reorderCities'), 'Alt + ↑ / ↓', t('guide.chapter.focusACityCardInClock')],
        [t('guide.chapter.openCityMenu'), 'Shift + F10', t('guide.chapter.focusACityCardToOpen')],
      ],
    ],
    [
      'chat',
      t('guide.chapter.chat'),
      [
        [
          t('guide.chapter.insertLineBreak'),
          'Shift + Enter',
          t('guide.chapter.startAnotherLineInChatWithout'),
        ],
        [
          t('guide.chapter.chooseAMemberToMention'),
          '@ → ↑ / ↓ → Tab',
          t('guide.chapter.typeSelectAMemberWithOr'),
        ],
      ],
    ],
  ] as const;
