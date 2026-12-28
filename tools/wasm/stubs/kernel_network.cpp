// SPDX-License-Identifier: AGPL-3.0-only
// Browser build: no network access. Remote pictures (linked images) are reported
// as not downloaded, so the converter keeps going and shows the picture as
// missing, as Office does offline, instead of aborting on an unresolved import.
#include "Common/Network/FileTransporter/include/FileTransporter.h"

namespace NSNetwork
{
	namespace NSFileTransport
	{
		CFileDownloader::CFileDownloader(std::wstring, bool) : m_pInternal(nullptr) {}
		CFileDownloader::~CFileDownloader() {}
		void CFileDownloader::SetSession(CSession*) {}
		void CFileDownloader::SetFilePath(const std::wstring&) {}
		std::wstring CFileDownloader::GetFilePath() { return std::wstring(); }
		bool CFileDownloader::IsFileDownloaded() { return false; }
		void CFileDownloader::SetFileUrl(const std::wstring&, bool) {}
		bool CFileDownloader::DownloadSync() { return false; }
		void CFileDownloader::DownloadAsync() {}
		void CFileDownloader::Start(int) {}
		int CFileDownloader::GetPriority() { return 0; }
		void CFileDownloader::Suspend() {}
		void CFileDownloader::Resume() {}
		void CFileDownloader::Stop() {}
		void CFileDownloader::StopNoJoin() {}
		void CFileDownloader::Cancel() {}
		int CFileDownloader::IsRunned() { return 0; }
		void CFileDownloader::SetEvent_OnProgress(std::function<void(int)>) {}
		void CFileDownloader::SetEvent_OnComplete(std::function<void(int)>) {}
	}
}
